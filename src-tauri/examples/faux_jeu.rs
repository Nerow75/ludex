#![windows_subsystem = "windows"]

#[cfg(windows)]
fn main() -> windows::core::Result<()> {
    jeu::run()
}

#[cfg(not(windows))]
fn main() {}

#[cfg(windows)]
mod jeu {
    use std::hint::black_box;
    use windows::Win32::Foundation::{HMODULE, HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::Graphics::Direct3D::{D3D_DRIVER_TYPE, D3D_DRIVER_TYPE_HARDWARE, D3D_DRIVER_TYPE_WARP};
    use windows::Win32::Graphics::Direct3D11::{
        D3D11_CREATE_DEVICE_FLAG, D3D11_SDK_VERSION, D3D11CreateDeviceAndSwapChain, ID3D11Device, ID3D11DeviceContext, ID3D11RenderTargetView,
        ID3D11Texture2D,
    };
    use windows::Win32::Graphics::Dxgi::Common::{DXGI_FORMAT_R8G8B8A8_UNORM, DXGI_MODE_DESC, DXGI_SAMPLE_DESC};
    use windows::Win32::Graphics::Dxgi::{DXGI_PRESENT, DXGI_SWAP_CHAIN_DESC, DXGI_SWAP_EFFECT_FLIP_DISCARD, DXGI_USAGE_RENDER_TARGET_OUTPUT, IDXGISwapChain};
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DispatchMessageW, GetSystemMetrics, MSG, PM_REMOVE, PeekMessageW, PostQuitMessage, RegisterClassW,
        SM_CXSCREEN, SM_CYSCREEN, WINDOW_EX_STYLE, WM_DESTROY, WM_QUIT, WNDCLASSW, WS_POPUP, WS_VISIBLE,
    };
    use windows::core::{Result, w};

    const WORK_PER_FRAME: u64 = 12_000_000;

    unsafe extern "system" fn on_message(hwnd: HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
        if msg == WM_DESTROY {
            unsafe { PostQuitMessage(0) };
            return LRESULT(0);
        }
        unsafe { DefWindowProcW(hwnd, msg, w, l) }
    }

    fn window(width: i32, height: i32) -> Result<HWND> {
        unsafe {
            let module = GetModuleHandleW(None)?;
            let class = WNDCLASSW { lpfnWndProc: Some(on_message), hInstance: module.into(), lpszClassName: w!("LudexFauxJeu"), ..Default::default() };
            RegisterClassW(&class);
            let style = WS_POPUP | WS_VISIBLE;
            CreateWindowExW(WINDOW_EX_STYLE(0), w!("LudexFauxJeu"), w!("Faux jeu"), style, 0, 0, width, height, None, None, Some(module.into()), None)
        }
    }

    type Device = (IDXGISwapChain, ID3D11Device, ID3D11DeviceContext);

    fn device(kind: D3D_DRIVER_TYPE, hwnd: HWND, width: u32, height: u32) -> Result<Device> {
        let desc = DXGI_SWAP_CHAIN_DESC {
            BufferDesc: DXGI_MODE_DESC { Width: width, Height: height, Format: DXGI_FORMAT_R8G8B8A8_UNORM, ..Default::default() },
            SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 },
            BufferUsage: DXGI_USAGE_RENDER_TARGET_OUTPUT,
            BufferCount: 2,
            OutputWindow: hwnd,
            Windowed: true.into(),
            SwapEffect: DXGI_SWAP_EFFECT_FLIP_DISCARD,
            ..Default::default()
        };
        let (mut chain, mut device, mut context) = (None, None, None);
        unsafe {
            D3D11CreateDeviceAndSwapChain(
                None,
                kind,
                HMODULE::default(),
                D3D11_CREATE_DEVICE_FLAG(0),
                None,
                D3D11_SDK_VERSION,
                Some(&desc),
                Some(&mut chain),
                Some(&mut device),
                None,
                Some(&mut context),
            )?;
        }
        match (chain, device, context) {
            (Some(chain), Some(device), Some(context)) => Ok((chain, device, context)),
            _ => Err(windows::core::Error::empty()),
        }
    }

    fn work(rounds: u64) -> u64 {
        (0..rounds).fold(0x9E37_79B9_7F4A_7C15, |x: u64, i| (x ^ i).rotate_left(13).wrapping_mul(0xBF58_476D_1CE4_E5B9))
    }

    fn frame_work(cores: u64) {
        std::thread::scope(|s| {
            for _ in 0..cores {
                s.spawn(move || black_box(work(black_box(WORK_PER_FRAME / cores))));
            }
        });
    }

    pub fn run() -> Result<()> {
        let (width, height) = unsafe { (GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN)) };
        let hwnd = window(width, height)?;
        let (chain, device, context) = device(D3D_DRIVER_TYPE_HARDWARE, hwnd, width as u32, height as u32)
            .or_else(|_| device(D3D_DRIVER_TYPE_WARP, hwnd, width as u32, height as u32))?;
        let buffer: ID3D11Texture2D = unsafe { chain.GetBuffer(0)? };
        let mut view: Option<ID3D11RenderTargetView> = None;
        unsafe { device.CreateRenderTargetView(&buffer, None, Some(&mut view))? };
        let view = view.ok_or_else(windows::core::Error::empty)?;
        let cores = std::thread::available_parallelism().map_or(4, |n| n.get() as u64);
        let mut frame = 0u32;
        loop {
            let mut msg = MSG::default();
            while unsafe { PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE) }.as_bool() {
                if msg.message == WM_QUIT {
                    return Ok(());
                }
                unsafe { DispatchMessageW(&msg) };
            }
            frame_work(cores);
            let shade = (frame % 200) as f32 / 200.0;
            unsafe {
                context.OMSetRenderTargets(Some(&[Some(view.clone())]), None);
                context.ClearRenderTargetView(&view, &[shade, 0.2, 0.4, 1.0]);
                let _ = chain.Present(0, DXGI_PRESENT(0));
            }
            frame = frame.wrapping_add(1);
        }
    }
}
