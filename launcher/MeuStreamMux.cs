using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyVersion("1.6.2.0")]
[assembly: System.Reflection.AssemblyFileVersion("1.6.2.0")]
[assembly: System.Reflection.AssemblyInformationalVersion("1.6.2")]

internal static class Program
{
    internal static int Port = 7000;
    internal static string Panel { get { return "http://localhost:" + Port + "/configure"; } }
    [STAThread]
    private static void Main(string[] args)
    {
        foreach (string arg in args)
        {
            if (!arg.StartsWith("--port=", StringComparison.Ordinal)) continue;
            int port;
            if (!int.TryParse(arg.Substring(7), out port) || port < 1024 || port > 65535) return;
            Port = port;
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var instance = new Mutex(false, @"Local\MeuStreamMux.Tray." + Port))
        {
            bool owned;
            try { owned = instance.WaitOne(0); }
            catch (AbandonedMutexException) { owned = true; }
            if (!owned) { OpenPanel(); return; }
            try
            {
                if (PortInUse()) { OpenPanel(); return; }
                SynchronizationContext.SetSynchronizationContext(new WindowsFormsSynchronizationContext());
                using (var tray = new MuxTray()) Application.Run(tray);
            }
            catch (Exception error)
            {
                MessageBox.Show(error.Message, "MeuStreamMux", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            finally { instance.ReleaseMutex(); }
        }
    }

    internal static bool PortInUse()
    {
        foreach (var endpoint in IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners())
            if (endpoint.Port == Port) return true;
        return false;
    }

    internal static void OpenPanel()
    {
        try { Process.Start(new ProcessStartInfo(Panel) { UseShellExecute = true }); }
        catch (Exception error) { MessageBox.Show(error.Message, "MeuStreamMux"); }
    }
}

internal sealed class MuxTray : ApplicationContext
{
    private readonly NotifyIcon tray;
    private readonly ContextMenuStrip menu;
    private readonly System.Windows.Forms.Timer begin;
    private readonly Icon icon;
    private readonly System.Windows.Forms.Timer searchPoll;
    private readonly ToolStripMenuItem searchNotices;
    private long? lastBackgroundPairAt;
    private bool readingStatus;
    private ServerJob server;
    private bool changing;
    private bool exiting;

    internal MuxTray()
    {
        icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        menu = new ContextMenuStrip();
        menu.Items.Add("Abrir Painel de Configurações", null, (sender, args) => Program.OpenPanel());
        menu.Items.Add("Copiar Link Local (127.0.0.1)", null, async (sender, args) => await CopyLink("local"));
        menu.Items.Add("Copiar Link da Rede (Wi-Fi)", null, async (sender, args) => await CopyLink("lan"));
        searchNotices = new ToolStripMenuItem("Notificações de Busca Concluída") { Checked = true, CheckOnClick = true };
        menu.Items.Add(searchNotices);
        menu.Items.Add("Testar Notificação Agora", null, (sender, args) => ShowNotice("Notificação de teste do MeuStreamMux."));
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Reiniciar Servidor", null, async (sender, args) => await Restart());
        menu.Items.Add("Sair", null, (sender, args) => ExitThread());
        tray = new NotifyIcon {
            Icon = icon ?? SystemIcons.Application,
            Text = "MeuStreamMux • Porta " + Program.Port,
            ContextMenuStrip = menu,
            Visible = true
        };
        tray.DoubleClick += (sender, args) => Program.OpenPanel();
        begin = new System.Windows.Forms.Timer { Interval = 1 };
        begin.Tick += async (sender, args) => { begin.Stop(); await Start(true); };
        searchPoll = new System.Windows.Forms.Timer { Interval = 3000 };
        searchPoll.Tick += async (sender, args) => await PollSearch();
        searchPoll.Start();
        begin.Start();
    }

    private async Task Start(bool openPanel)
    {
        if (changing || exiting) return;
        changing = true;
        try
        {
            if (Program.PortInUse())
            {
                if (openPanel) Program.OpenPanel();
                ExitThread();
                return;
            }
            lastBackgroundPairAt = null;
            server = ServerJob.Start(AppDomain.CurrentDomain.BaseDirectory);
            var limit = Stopwatch.StartNew();
            while (!exiting && server.Running && limit.ElapsedMilliseconds < 12000)
            {
                if (await Task.Run(() => IsServerReady()))
                {
                    if (!exiting && openPanel) { Program.OpenPanel(); await CheckUpdate(); }
                    return;
                }
                await Task.Delay(250);
            }
            if (!exiting)
            {
                if (!server.Running) { server.Dispose(); server = null; }
                ShowNotice("O servidor não respondeu na porta " + Program.Port + ". Confira os arquivos ou tente reiniciar.");
            }
        }
        catch (Exception error) { if (!exiting) ShowNotice(error.Message); }
        finally { changing = false; }
    }

    private const string VersionUrl = "https://raw.githubusercontent.com/darkk2493/MeuStreamMux-Windows/main/version.json";
    private const string ReleasePage = "https://github.com/darkk2493/MeuStreamMux-Windows/releases/latest";

    private static Version AvailableVersion(string json)
    {
        var data = new JavaScriptSerializer { MaxJsonLength = 16384 }.Deserialize<Dictionary<string, object>>(json);
        object value;
        Version remote;
        if (data == null || !data.TryGetValue("version", out value) ||
            !Version.TryParse(Convert.ToString(value).Trim().TrimStart('v', 'V'), out remote) ||
            remote.Build < 0) return null;
        var local = typeof(Program).Assembly.GetName().Version;
        return new Version(remote.Major, remote.Minor, remote.Build) >
            new Version(local.Major, local.Minor, local.Build) ? remote : null;
    }

    private async Task CheckUpdate()
    {
        try
        {
            var update = await Task.Run(() => {
                ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
                var req = (HttpWebRequest)WebRequest.Create(VersionUrl);
                req.AllowAutoRedirect = false;
                req.Timeout = req.ReadWriteTimeout = 5000;
                req.UserAgent = "MeuStreamMux-Windows/" + Application.ProductVersion;
                req.Headers[HttpRequestHeader.CacheControl] = "no-cache";
                using (var response = req.GetResponse())
                using (var reader = new StreamReader(response.GetResponseStream()))
                {
                    var buffer = new char[16385];
                    int length = reader.ReadBlock(buffer, 0, buffer.Length);
                    return length < buffer.Length ? AvailableVersion(new string(buffer, 0, length)) : null;
                }
            });
            if (exiting || update == null) return;
            if (MessageBox.Show("A versão " + update + " do MeuStreamMux está disponível. Abrir a página de versões no GitHub?",
                "Atualização disponível", MessageBoxButtons.YesNo, MessageBoxIcon.Information,
                MessageBoxDefaultButton.Button2) == DialogResult.Yes)
                Process.Start(new ProcessStartInfo(ReleasePage) { UseShellExecute = true });
        }
        catch (Exception error) { Debug.WriteLine("Verificação de atualização: " + error.GetType().Name); }
    }

    private async Task Restart()
    {
        if (changing || exiting) return;
        if (server != null)
        {
            server.Dispose();
            server = null;
        }
        await Start(false);
    }

    private static Dictionary<string, object> Read(string path)
    {
        var request = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + Program.Port + path);
        request.Proxy = null;
        request.AllowAutoRedirect = false;
        request.Timeout = 1500;
        request.ReadWriteTimeout = 1500;
        using (var response = request.GetResponse())
        using (var reader = new StreamReader(response.GetResponseStream()))
            return new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(reader.ReadToEnd());
    }

    private static bool IsServerReady()
    {
        try
        {
            object id;
            return Read("/manifest.json").TryGetValue("id", out id) && (string)id == "local.meustreammux";
        }
        catch { return false; }
    }

    private async Task PollSearch()
    {
        if (readingStatus || exiting || server == null || !server.Running) return;
        var owner = server;
        readingStatus = true;
        try
        {
            var status = await Task.Run(() => Read("/api/status?light=1"));
            if (exiting || server != owner || !owner.Running) return;
            object value;
            if (!status.TryGetValue("lastBackgroundPairAt", out value)) return;
            long current;
            if (!long.TryParse(Convert.ToString(value, System.Globalization.CultureInfo.InvariantCulture), out current) || current < 0) return;
            if (lastBackgroundPairAt.HasValue && current > 0 && current != lastBackgroundPairAt.Value && searchNotices.Checked)
                ShowNotice("Busca em segundo plano concluída — atualize a lista no Nuvio!");
            lastBackgroundPairAt = current;
        }
        catch (WebException) { /* The server may still be starting. */ }
        catch (ArgumentException) { /* Ignore a non-JSON status response. */ }
        finally { readingStatus = false; }
    }

    private async Task CopyLink(string key)
    {
        if (exiting) return;
        try
        {
            var link = await Task.Run(() => {
                var links = (Dictionary<string, object>)Read("/api/config")["links"];
                return (string)links[key];
            });
            if (exiting) return;
            Clipboard.SetText(link);
            ShowNotice(key == "lan" ? "Link de rede copiado." : "Link local copiado.");
        }
        catch { if (!exiting) ShowNotice("Não foi possível copiar o link. Confira se o servidor iniciou."); }
    }

    private void ShowNotice(string message)
    {
        tray.ShowBalloonTip(3500, "MeuStreamMux", message, ToolTipIcon.Info);
    }

    protected override void ExitThreadCore()
    {
        exiting = true;
        begin.Stop();
        searchPoll.Stop();
        if (server != null) { server.Dispose(); server = null; }
        tray.Visible = false;
        base.ExitThreadCore();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            if (server != null) server.Dispose();
            begin.Dispose();
            searchPoll.Dispose();
            tray.Dispose();
            menu.Dispose();
            if (icon != null) icon.Dispose();
        }
        base.Dispose(disposing);
    }
}

internal sealed class ServerJob : IDisposable
{
    private IntPtr job;
    private IntPtr process;
    internal bool Running { get { return process != IntPtr.Zero && WaitForSingleObject(process, 0) == 258; } }

    internal static ServerJob Start(string folder)
    {
        var node = Path.Combine(folder, "bin", "node.exe");
        var script = Path.Combine(folder, "server.mjs");
        if (!File.Exists(node) || !File.Exists(script))
            throw new InvalidOperationException("Não encontrei bin\\node.exe ou server.mjs na pasta do lançador.");

        var owner = new ServerJob();
        var child = new ProcessInfo();
        try
        {
            owner.job = CreateJobObject(IntPtr.Zero, null);
            if (owner.job == IntPtr.Zero) throw new Win32Exception();
            var limits = new ExtendedLimits();
            limits.Basic.LimitFlags = 0x2000; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            if (!SetInformationJobObject(owner.job, 9, ref limits, (uint)Marshal.SizeOf(limits)))
                throw new Win32Exception();

            var startup = new StartupInfo();
            startup.Size = (uint)Marshal.SizeOf(startup);
            var command = new StringBuilder("\"" + node + "\" \"" + script + "\"");
            // Suspend until the process is attached to the job, before it can spawn FFmpeg.
            var oldPort = Environment.GetEnvironmentVariable("PORT");
            try
            {
                Environment.SetEnvironmentVariable("PORT", Program.Port.ToString(System.Globalization.CultureInfo.InvariantCulture));
                if (!CreateProcess(node, command, IntPtr.Zero, IntPtr.Zero, false, 0x08000004,
                    IntPtr.Zero, folder, ref startup, out child)) throw new Win32Exception();
            }
            finally { Environment.SetEnvironmentVariable("PORT", oldPort); }
            owner.process = child.Process;
            if (!AssignProcessToJobObject(owner.job, child.Process) || ResumeThread(child.Thread) == uint.MaxValue)
                throw new Win32Exception();
            return owner;
        }
        catch
        {
            if (child.Process != IntPtr.Zero) TerminateProcess(child.Process, 1);
            owner.Dispose();
            throw;
        }
        finally
        {
            if (child.Thread != IntPtr.Zero) CloseHandle(child.Thread);
        }
    }

    public void Dispose()
    {
        if (job != IntPtr.Zero) { CloseHandle(job); job = IntPtr.Zero; }
        if (process != IntPtr.Zero)
        {
            WaitForSingleObject(process, 3000);
            CloseHandle(process);
            process = IntPtr.Zero;
        }
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct StartupInfo
    {
        internal uint Size;
        internal string Reserved, Desktop, Title;
        internal uint X, Y, XSize, YSize, XCount, YCount, Fill, Flags;
        internal ushort ShowWindow, Reserved2Size;
        internal IntPtr Reserved2, StdIn, StdOut, StdErr;
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct ProcessInfo { internal IntPtr Process, Thread; internal uint ProcessId, ThreadId; }
    [StructLayout(LayoutKind.Sequential)]
    private struct BasicLimits
    {
        internal long PerProcessTime, PerJobTime;
        internal uint LimitFlags;
        internal UIntPtr MinWorkingSet, MaxWorkingSet;
        internal uint ActiveProcesses;
        internal UIntPtr Affinity;
        internal uint Priority, Scheduling;
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct IoCounts { internal ulong Reads, Writes, Other, ReadBytes, WrittenBytes, OtherBytes; }
    [StructLayout(LayoutKind.Sequential)]
    private struct ExtendedLimits
    {
        internal BasicLimits Basic;
        internal IoCounts Io;
        internal UIntPtr ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory;
    }

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool SetInformationJobObject(IntPtr job, int kind, ref ExtendedLimits info, uint length);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool CreateProcess(string application, StringBuilder command, IntPtr processAttributes,
        IntPtr threadAttributes, bool inherit, uint flags, IntPtr environment, string directory,
        ref StartupInfo startup, out ProcessInfo process);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern uint ResumeThread(IntPtr thread);
    [DllImport("kernel32.dll")]
    private static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll")]
    private static extern bool TerminateProcess(IntPtr process, uint code);
    [DllImport("kernel32.dll")]
    private static extern uint WaitForSingleObject(IntPtr handle, uint wait);
}
