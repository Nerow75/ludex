using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Threading;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class Enumerateur { }

[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IEnumerateur
{
    int EnumAudioEndpoints(int flux, int etat, out IntPtr liste);
    int GetDefaultAudioEndpoint(int flux, int role, out ISortie sortie);
}

[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISortie
{
    int Activate(ref Guid iid, int contexte, IntPtr parametres, out IntPtr objet);
    int OpenPropertyStore(int acces, out IntPtr proprietes);
    int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
}

static class Outil
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Mode
    {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Nom;
        public short Version, Pilote, Taille, Supplement;
        public int Champs, X, Y, Orientation, Fixe;
        public short Couleur, Duplex, YRes, Option, Assemble;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Forme;
        public short Pouce;
        public int Bits, Largeur, Hauteur, Drapeaux, Frequence, A, B, C, D, E, F, G, H;
    }

    struct Cadre { public int Gauche, Haut, Droite, Bas; }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettingsW(string ecran, int mode, ref Mode resultat);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr fenetre);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr fenetre, out Cadre cadre);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern void mouse_event(int action, int x, int y, int donnee, IntPtr extra);
    [DllImport("user32.dll")] static extern void keybd_event(byte touche, byte code, int action, IntPtr extra);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    static string Etat()
    {
        var mode = new Mode();
        mode.Taille = (short)Marshal.SizeOf(typeof(Mode));
        EnumDisplaySettingsW(null, -1, ref mode);
        string son = "aucune";
        try
        {
            ISortie sortie;
            if (((IEnumerateur)new Enumerateur()).GetDefaultAudioEndpoint(0, 0, out sortie) == 0) sortie.GetId(out son);
        }
        catch (Exception e) { son = e.Message; }
        return mode.Largeur + "x" + mode.Hauteur + " " + mode.Frequence + " Hz, son " + son;
    }

    [STAThread]
    static int Main(string[] args)
    {
        SetProcessDPIAware();
        if (args[0] == "etat") { Console.WriteLine(Etat()); return 0; }
        if (args[0] == "photo")
        {
            var ecran = System.Windows.Forms.Screen.PrimaryScreen.Bounds;
            using (var image = new Bitmap(ecran.Width, ecran.Height))
            {
                using (var dessin = Graphics.FromImage(image)) dessin.CopyFromScreen(ecran.Location, Point.Empty, ecran.Size);
                image.Save(args[1], ImageFormat.Png);
            }
            return 0;
        }
        if (args[0] == "devant")
        {
            for (int i = 0; i < 50; i++)
            {
                foreach (var p in Process.GetProcessesByName(args[1]))
                {
                    if (p.MainWindowHandle == IntPtr.Zero) continue;
                    // Windows refuse de passer une fenêtre devant à qui n'a pas reçu la dernière touche : Alt lève ce refus.
                    keybd_event(0x12, 0, 0, IntPtr.Zero);
                    SetForegroundWindow(p.MainWindowHandle);
                    keybd_event(0x12, 0, 2, IntPtr.Zero);
                    Thread.Sleep(200);
                    if (GetForegroundWindow() == p.MainWindowHandle) { Console.WriteLine("devant"); return 0; }
                }
                Thread.Sleep(200);
            }
            Console.WriteLine("pas devant");
            return 1;
        }
        IntPtr fenetre = IntPtr.Zero;
        foreach (var p in Process.GetProcessesByName("ludex")) if (p.MainWindowHandle != IntPtr.Zero) fenetre = p.MainWindowHandle;
        if (fenetre == IntPtr.Zero) { Console.WriteLine("fenêtre introuvable"); return 1; }
        SetForegroundWindow(fenetre);
        Thread.Sleep(300);
        Cadre c;
        GetWindowRect(fenetre, out c);
        SetCursorPos((c.Gauche + c.Droite) / 2, (c.Haut + c.Bas) / 2);
        Thread.Sleep(200);
        if (args[0] == "souris")
        {
            int bouton = int.Parse(args[1]);
            mouse_event(0x80, 0, 0, bouton, IntPtr.Zero);
            Thread.Sleep(60);
            mouse_event(0x100, 0, 0, bouton, IntPtr.Zero);
        }
        Console.WriteLine("premier plan : " + (GetForegroundWindow() == fenetre));
        return 0;
    }
}
