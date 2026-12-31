// File and pipe adapter for the native Shiki solver on Windows.
using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Collections.Generic;
using System.Web.Script.Serialization;

class Launcher {
    static string Quote(string value) {
        // Paths and flags are individual arguments. Never invoke a shell.
        if (value.Contains("\"") || value.EndsWith("\\")) throw new ArgumentException("Invalid argument " + value);
        return "\"" + value + "\"";
    }

    static int Main(string[] args) {
        var options = new List<string>();
        string input = null, spool = null, policy = null, title = "no";
        try {
            for (int i = 0; i < args.Length; ++i) {
                string arg = args[i];
                if (arg == "--help" || arg == "-h") {
                    Console.WriteLine("kairo [--title] [--wave] [--rtol N] [--format csv|json|raw|svg] [--trace NAME] FILE.cir|-");
                    return 0;
                }
                if (arg == "--title") { title = "yes"; continue; }
                if (arg == "--wave") { options.Add(arg); continue; }
                if (arg == "--format" || arg == "--rtol" || arg == "--trace" || arg == "--engine") {
                    if (++i == args.Length) throw new ArgumentException("Missing option value");
                    if (arg == "--engine") {
                        if (args[i] != "shiki") throw new ArgumentException("Only Shiki is bundled on Windows");
                    } else { options.Add(arg); options.Add(args[i]); }
                    continue;
                }
                if (input != null || (arg.StartsWith("-") && arg != "-")) throw new ArgumentException("Expected a single input deck");
                input = arg;
            }
            if (input == null) throw new ArgumentException("Expected FILE.cir or -");
            if (input == "-") {
                var path = Path.GetFullPath(Path.GetRandomFileName());
                using (var dest = new FileStream(path, FileMode.CreateNew, FileAccess.Write)) {
                    spool = path;
                    Console.OpenStandardInput().CopyTo(dest);
                }
                input = spool;
            }
            input = Path.GetFullPath(input);
            policy = Path.GetTempFileName();
            var spec = new { files = new { root = Path.GetDirectoryName(input), allow = new []{"read"} } };
            File.WriteAllText(policy, new JavaScriptSerializer().Serialize(spec), new UTF8Encoding(false));
            var argv = new List<string> { "--policy", policy, "--", Path.GetFileName(input), title };
            argv.AddRange(options);
            var core = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "bin", "kairo-core.exe");
            using (var process = Process.Start(new ProcessStartInfo(core, String.Join(" ", argv.ConvertAll(Quote))) { UseShellExecute = false })) {
                process.WaitForExit();
                return process.ExitCode;
            }
        } catch (Exception error) {
            Console.Error.WriteLine(error.Message);
            return 2;
        } finally {
            if (spool != null) File.Delete(spool);
            if (policy != null) File.Delete(policy);
        }
    }
}
