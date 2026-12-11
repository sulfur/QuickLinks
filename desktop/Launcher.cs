using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

[assembly: AssemblyTitle("QuickLinks 2")]
[assembly: AssemblyProduct("QuickLinks")]
[assembly: AssemblyDescription("QuickLinks desktop launcher")]
[assembly: AssemblyFileVersion("2.0.0.0")]

internal static class Launcher
{
    [STAThread]
    private static int Main()
    {
        string directory = AppDomain.CurrentDomain.BaseDirectory;
        string runtime = Path.Combine(directory, "runtime", "electron.exe");

        try
        {
            using (Process.Start(new ProcessStartInfo
            {
                FileName = runtime,
                Arguments = "\"" + Path.Combine(directory, ".") + "\"",
                WorkingDirectory = directory,
                UseShellExecute = false,
                CreateNoWindow = true
            }))
            {
                return 0;
            }
        }
        catch (Win32Exception error)
        {
            MessageBox.Show("Avvio di QuickLinks non riuscito.\n\n" + error.Message,
                "QuickLinks 2", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}