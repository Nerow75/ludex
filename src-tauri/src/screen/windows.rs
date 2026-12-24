use super::keeper::{Device, Display, RateChange, Role};
use super::{playable_rates, Output};
use std::ffi::c_void;
use std::mem::size_of;
use std::time::{Duration, Instant};
use windows::core::{Interface, GUID, HRESULT, HSTRING, IUnknown, PCWSTR, PWSTR};
use windows::Win32::Devices::Display::*;
use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
use windows::Win32::Foundation::{CloseHandle, ERROR_SUCCESS};
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::Media::Audio::{eConsole, eMultimedia, eRender, ERole, IMMDevice, IMMDeviceEnumerator, MMDeviceEnumerator, DEVICE_STATE_ACTIVE};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED, STGM_READ};
use windows::Win32::System::Threading::{OpenProcess, WaitForSingleObject, INFINITE, PROCESS_SYNCHRONIZE};

const GET_COLOR_INFO_2: DISPLAYCONFIG_DEVICE_INFO_TYPE = DISPLAYCONFIG_DEVICE_INFO_TYPE(15);
const SET_HDR_STATE: DISPLAYCONFIG_DEVICE_INFO_TYPE = DISPLAYCONFIG_DEVICE_INFO_TYPE(16);
const HDR_SETTLE: Duration = Duration::from_secs(3);
const POLICY_CLIENT: GUID = GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);
const POLICY_CONFIG: GUID = GUID::from_u128(0xf8679f50_850a_41cf_9c72_430f290290c8);
const RUN_ONCE: &str = r"Software\Microsoft\Windows\CurrentVersion\RunOnce";
const RUN_ONCE_NAME: &str = "LudexEcran";

#[repr(C)]
#[derive(Clone, Copy, Default)]
struct ColorInfo2 {
    header: DISPLAYCONFIG_DEVICE_INFO_HEADER,
    flags: u32,
    encoding: i32,
    bits: u32,
    mode: i32,
}

#[repr(C)]
#[derive(Clone, Copy, Default)]
struct HdrState {
    header: DISPLAYCONFIG_DEVICE_INFO_HEADER,
    flags: u32,
}

#[repr(C)]
struct PolicyConfigVtbl {
    unknown: [usize; 3],
    skipped: [usize; 10],
    set_default_endpoint: unsafe extern "system" fn(*mut c_void, PCWSTR, ERole) -> HRESULT,
}

pub struct ThisPc;

struct Target {
    id: String,
    gdi: HSTRING,
    path: DISPLAYCONFIG_PATH_INFO,
    primary: bool,
}

struct Hdr {
    on: bool,
    recent: bool,
}

fn text(wide: &[u16]) -> String {
    String::from_utf16_lossy(&wide[..wide.iter().position(|&c| c == 0).unwrap_or(wide.len())])
}

fn header<T>(kind: DISPLAYCONFIG_DEVICE_INFO_TYPE, path: &DISPLAYCONFIG_PATH_INFO) -> DISPLAYCONFIG_DEVICE_INFO_HEADER {
    DISPLAYCONFIG_DEVICE_INFO_HEADER { r#type: kind, size: size_of::<T>() as u32, adapterId: path.targetInfo.adapterId, id: path.targetInfo.id }
}

fn targets() -> Vec<Target> {
    let (mut path_count, mut mode_count) = (0u32, 0u32);
    if unsafe { GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, &mut path_count, &mut mode_count) } != ERROR_SUCCESS {
        return Vec::new();
    }
    let mut paths = vec![DISPLAYCONFIG_PATH_INFO::default(); path_count as usize];
    let mut modes = vec![DISPLAYCONFIG_MODE_INFO::default(); mode_count as usize];
    let read = unsafe { QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS, &mut path_count, paths.as_mut_ptr(), &mut mode_count, modes.as_mut_ptr(), None) };
    if read != ERROR_SUCCESS {
        return Vec::new();
    }
    paths.truncate(path_count as usize);
    modes.truncate(mode_count as usize);
    paths
        .into_iter()
        .filter_map(|path| {
            let mut source = DISPLAYCONFIG_SOURCE_DEVICE_NAME {
                header: DISPLAYCONFIG_DEVICE_INFO_HEADER {
                    r#type: DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME,
                    size: size_of::<DISPLAYCONFIG_SOURCE_DEVICE_NAME>() as u32,
                    adapterId: path.sourceInfo.adapterId,
                    id: path.sourceInfo.id,
                },
                ..Default::default()
            };
            if unsafe { DisplayConfigGetDeviceInfo(&mut source.header) } != 0 {
                return None;
            }
            let mut name = DISPLAYCONFIG_TARGET_DEVICE_NAME {
                header: header::<DISPLAYCONFIG_TARGET_DEVICE_NAME>(DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME, &path),
                ..Default::default()
            };
            let named = unsafe { DisplayConfigGetDeviceInfo(&mut name.header) } == 0;
            let gdi = text(&source.viewGdiDeviceName);
            let monitor = if named { text(&name.monitorDevicePath) } else { String::new() };
            let mode = modes.get(unsafe { path.sourceInfo.Anonymous.modeInfoIdx } as usize);
            let primary = mode.filter(|m| m.infoType == DISPLAYCONFIG_MODE_INFO_TYPE_SOURCE).is_some_and(|m| {
                let at = unsafe { m.Anonymous.sourceMode.position };
                at.x == 0 && at.y == 0
            });
            Some(Target { id: if monitor.is_empty() { gdi.clone() } else { monitor }, gdi: HSTRING::from(gdi), path, primary })
        })
        .collect()
}

fn target(id: Option<&str>) -> Option<Target> {
    targets().into_iter().find(|t| id.map_or(t.primary, |id| t.id == id))
}

fn hdr(path: &DISPLAYCONFIG_PATH_INFO) -> Option<Hdr> {
    let mut recent = ColorInfo2 { header: header::<ColorInfo2>(GET_COLOR_INFO_2, path), ..Default::default() };
    if unsafe { DisplayConfigGetDeviceInfo((&raw mut recent).cast()) } == 0 {
        return (recent.flags & 1 << 4 != 0).then_some(Hdr { on: recent.flags & 1 << 5 != 0, recent: true });
    }
    let mut old = DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO {
        header: header::<DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO>(DISPLAYCONFIG_DEVICE_INFO_GET_ADVANCED_COLOR_INFO, path),
        ..Default::default()
    };
    if unsafe { DisplayConfigGetDeviceInfo((&raw mut old).cast()) } != 0 {
        return None;
    }
    let flags = unsafe { old.Anonymous.value };
    let (supported, enabled, wide_only, disabled) = (flags & 1 != 0, flags & 2 != 0, flags & 4 != 0, flags & 8 != 0);
    (supported && !disabled).then_some(Hdr { on: enabled && !wide_only, recent: false })
}

fn mode(gdi: &HSTRING, which: ENUM_DISPLAY_SETTINGS_MODE) -> Option<DEVMODEW> {
    let mut mode = DEVMODEW { dmSize: size_of::<DEVMODEW>() as u16, ..Default::default() };
    unsafe { EnumDisplaySettingsExW(gdi, which, &mut mode, ENUM_DISPLAY_SETTINGS_FLAGS(0)) }.as_bool().then_some(mode)
}

fn rates(gdi: &HSTRING, now: &DEVMODEW) -> Vec<u32> {
    let interlaced = |m: &DEVMODEW| unsafe { m.Anonymous2.dmDisplayFlags } & DM_INTERLACED.0 != 0;
    let found = (0..).map_while(|i| mode(gdi, ENUM_DISPLAY_SETTINGS_MODE(i))).filter(|m| {
        m.dmPelsWidth == now.dmPelsWidth && m.dmPelsHeight == now.dmPelsHeight && m.dmBitsPerPel == now.dmBitsPerPel && !interlaced(m)
    });
    playable_rates(found.map(|m| m.dmDisplayFrequency), now.dmDisplayFrequency)
}

fn changed(result: DISP_CHANGE) -> Result<(), String> {
    if result == DISP_CHANGE_SUCCESSFUL { Ok(()) } else { Err(format!("ChangeDisplaySettingsEx {}", result.0)) }
}

fn away() -> String {
    tr!("écran débranché", "display disconnected")
}

struct Com(bool);

impl Com {
    fn open() -> Com {
        Com(unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok())
    }
}

impl Drop for Com {
    fn drop(&mut self) {
        if self.0 {
            unsafe { CoUninitialize() };
        }
    }
}

fn endpoints() -> windows::core::Result<IMMDeviceEnumerator> {
    unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) }
}

fn taken(raw: PWSTR) -> Option<String> {
    let value = unsafe { raw.to_string() }.ok();
    unsafe { CoTaskMemFree(Some(raw.0 as *const c_void)) };
    value
}

fn endpoint_id(device: &IMMDevice) -> Option<String> {
    taken(unsafe { device.GetId() }.ok()?)
}

fn endpoint_name(device: &IMMDevice) -> Option<String> {
    let store = unsafe { device.OpenPropertyStore(STGM_READ) }.ok()?;
    let value = unsafe { store.GetValue(&PKEY_Device_FriendlyName) }.ok()?;
    Some(value.to_string()).filter(|name| !name.is_empty())
}

fn win_role(role: Role) -> ERole {
    match role {
        Role::Console => eConsole,
        Role::Multimedia => eMultimedia,
    }
}

fn set_default_endpoint(id: &str, role: ERole) -> windows::core::Result<()> {
    let client: IUnknown = unsafe { CoCreateInstance(&POLICY_CLIENT, None, CLSCTX_ALL) }?;
    let mut raw = std::ptr::null_mut();
    unsafe { client.query(&POLICY_CONFIG, &mut raw) }.ok()?;
    let policy = unsafe { IUnknown::from_raw(raw) };
    let id = HSTRING::from(id);
    let table = unsafe { *(raw as *const *const PolicyConfigVtbl) };
    let result = unsafe { ((*table).set_default_endpoint)(policy.as_raw(), PCWSTR(id.as_ptr()), role) };
    result.ok()
}

impl Device for ThisPc {
    fn display(&self, id: Option<&str>) -> Option<Display> {
        let target = target(id)?;
        let now = mode(&target.gdi, ENUM_CURRENT_SETTINGS)?;
        let saved = mode(&target.gdi, ENUM_REGISTRY_SETTINGS).unwrap_or(now);
        Some(Display {
            hdr: hdr(&target.path).map(|h| h.on),
            rate: now.dmDisplayFrequency,
            saved_rate: saved.dmDisplayFrequency,
            rates: rates(&target.gdi, &now),
            id: target.id,
        })
    }

    fn set_hdr(&self, id: &str, on: bool) -> Result<(), String> {
        let target = target(Some(id)).ok_or_else(away)?;
        let recent = hdr(&target.path).is_some_and(|h| h.recent);
        let kind = if recent { SET_HDR_STATE } else { DISPLAYCONFIG_DEVICE_INFO_SET_ADVANCED_COLOR_STATE };
        let state = HdrState { header: header::<HdrState>(kind, &target.path), flags: on.into() };
        let code = unsafe { DisplayConfigSetDeviceInfo((&raw const state).cast()) };
        if code != 0 {
            return Err(windows::core::Error::from_hresult(HRESULT::from_win32(code as u32)).message());
        }
        let started = Instant::now();
        while started.elapsed() < HDR_SETTLE {
            if self::target(Some(id)).and_then(|t| hdr(&t.path)).is_some_and(|h| h.on == on) {
                return Ok(());
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        Err(tr!("Windows n'a pas confirmé le changement", "Windows didn't confirm the change"))
    }

    fn set_rate(&self, id: &str, change: RateChange) -> Result<(), String> {
        let target = target(Some(id)).ok_or_else(away)?;
        let (hz, flags) = match change {
            RateChange::Reset => return changed(unsafe { ChangeDisplaySettingsExW(&target.gdi, None, None, CDS_TYPE(0), None) }),
            RateChange::Temporary(hz) => (hz, CDS_TYPE(0)),
            RateChange::Saved(hz) => (hz, CDS_UPDATEREGISTRY),
        };
        let mut wanted = mode(&target.gdi, ENUM_CURRENT_SETTINGS).ok_or_else(away)?;
        wanted.dmDisplayFrequency = hz;
        wanted.dmFields = DM_PELSWIDTH | DM_PELSHEIGHT | DM_BITSPERPEL | DM_DISPLAYFREQUENCY;
        changed(unsafe { ChangeDisplaySettingsExW(&target.gdi, Some(&wanted), None, CDS_TEST, None) })?;
        changed(unsafe { ChangeDisplaySettingsExW(&target.gdi, Some(&wanted), None, flags, None) })
    }

    fn outputs(&self) -> Vec<Output> {
        let _com = Com::open();
        let Ok(list) = endpoints().and_then(|all| unsafe { all.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE) }) else { return Vec::new() };
        let count = unsafe { list.GetCount() }.unwrap_or(0);
        (0..count)
            .filter_map(|i| unsafe { list.Item(i) }.ok())
            .filter_map(|device| Output { id: endpoint_id(&device)?, name: endpoint_name(&device)? }.clean())
            .collect()
    }

    fn output(&self, role: Role) -> Option<String> {
        let _com = Com::open();
        let device = unsafe { endpoints().ok()?.GetDefaultAudioEndpoint(eRender, win_role(role)) }.ok()?;
        endpoint_id(&device)
    }

    fn set_output(&self, role: Role, id: &str) -> Result<(), String> {
        let _com = Com::open();
        set_default_endpoint(id, win_role(role)).map_err(|e| e.message())
    }

    fn at_next_logon(&self, wanted: bool) {
        if let Err(e) = at_next_logon(RUN_ONCE_NAME, wanted) {
            log::warn!("Remise de l'écran à la prochaine session non préparée : {e}");
        }
    }
}

fn at_next_logon(name: &str, wanted: bool) -> std::io::Result<()> {
    let (key, _) = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER).create_subkey(RUN_ONCE)?;
    if wanted {
        let exe = std::env::current_exe()?;
        return key.set_value(name, &format!("\"{}\" {}", exe.display(), super::RESTORE_ARG));
    }
    match key.delete_value(name) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

pub fn wait_for_process(pid: u32) {
    let Ok(process) = (unsafe { OpenProcess(PROCESS_SYNCHRONIZE, false, pid) }) else { return };
    unsafe {
        WaitForSingleObject(process, INFINITE);
        let _ = CloseHandle(process);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_next_logon_entry_is_written_then_removed() {
        let name = format!("LudexEcranTest{}", std::process::id());
        let key = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
        let read = || key.open_subkey(RUN_ONCE).and_then(|k| k.get_value::<String, _>(&name)).ok();
        at_next_logon(&name, true).unwrap();
        let command = read().unwrap();
        at_next_logon(&name, false).unwrap();
        at_next_logon(&name, false).unwrap();
        assert!(command.starts_with('"') && command.ends_with(&format!(".exe\" {}", super::super::RESTORE_ARG)), "{command}");
        assert_eq!(read(), None);
    }

    #[test]
    fn waiting_for_a_process_ends_with_it() {
        let mut child = std::process::Command::new("cmd").args(["/C", "ping -n 2 127.0.0.1 >NUL"]).spawn().unwrap();
        wait_for_process(child.id());
        assert!(child.try_wait().unwrap().is_some());
    }

    #[test]
    fn the_layouts_match_the_windows_headers() {
        assert_eq!(size_of::<ColorInfo2>(), 36);
        assert_eq!(size_of::<HdrState>(), 24);
        assert_eq!(size_of::<HdrState>(), size_of::<DISPLAYCONFIG_SET_ADVANCED_COLOR_STATE>());
    }

    #[test]
    #[ignore = "lit l'écran et les sorties audio de ce PC, sans rien changer"]
    fn screen_this_pc() {
        let pc = ThisPc;
        println!("Écran principal : {:#?}", pc.display(None));
        for t in targets() {
            println!("{} {} principal={} hdr={:?}", t.gdi, t.id, t.primary, hdr(&t.path).map(|h| (h.on, h.recent)));
        }
        println!("Sorties audio : {:#?}", pc.outputs());
        println!("Par défaut : {:?} / {:?}", pc.output(Role::Console), pc.output(Role::Multimedia));
    }

    #[test]
    #[ignore = "change vraiment l'écran et le son de ce PC quelques secondes, puis remet tout"]
    fn screen_round_trip_this_pc() {
        let pc = ThisPc;
        let pause = || std::thread::sleep(Duration::from_secs(3));
        let before = pc.display(None).expect("écran principal");
        println!("Avant : {before:?}");
        if let Some(hz) = before.rates.iter().copied().find(|hz| *hz != before.rate) {
            let set = pc.set_rate(&before.id, RateChange::Temporary(hz));
            pause();
            println!("{hz} Hz : {set:?}, lu {:?}", pc.display(None).map(|d| (d.rate, d.saved_rate)));
            println!("Remis : {:?}", pc.set_rate(&before.id, RateChange::Reset));
            pause();
        }
        if let Some(on) = before.hdr {
            let set = pc.set_hdr(&before.id, !on);
            pause();
            println!("HDR {} : {set:?}, lu {:?}", !on, pc.display(None).map(|d| (d.hdr, d.rate)));
            println!("Remis : {:?}", pc.set_hdr(&before.id, on));
            pause();
        }
        let sound = pc.output(Role::Console);
        if let Some(sound) = &sound
            && let Some(other) = pc.outputs().into_iter().find(|o| o.id != *sound)
        {
            let set = pc.set_output(Role::Console, &other.id);
            println!("{} : {set:?}, lu {:?}", other.name, pc.output(Role::Console));
            println!("Remis : {:?}", pc.set_output(Role::Console, sound));
        }
        assert_eq!(pc.display(None), Some(before));
        assert_eq!(pc.output(Role::Console), sound);
    }
}
