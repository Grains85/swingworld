using System;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class Program
{
    private const string Identifier = "Swingworld";
    private static readonly object WriteLock = new object();
    private static readonly Connector.MessageCallback MessageCallback = OnMessage;
    private static readonly Connector.MessageCallback StatusCallback = OnStatus;
    private static readonly Connector.BallDataCallback BallCallback = OnBall;
    private static readonly Connector.ClubDataCallback ClubCallback = OnClub;
    private static int messageHandle;
    private static int statusHandle;
    private static int ballHandle;
    private static int clubHandle;
    private static volatile bool running = true;
    private static volatile bool connected;
    private static volatile bool ready;
    private static DateTime lastReadySent = DateTime.MinValue;

    private static int Main()
    {
        Console.OutputEncoding = Encoding.UTF8;
        Console.InputEncoding = Encoding.UTF8;
        AppDomain.CurrentDomain.ProcessExit += delegate { Shutdown(); };
        Console.CancelKeyPress += delegate(object sender, ConsoleCancelEventArgs e)
        {
            e.Cancel = true;
            running = false;
        };

        Thread stdin = new Thread(ReadStdin);
        stdin.IsBackground = true;
        stdin.Start();

        RegisterCallbacks();
        StartConnect();
        EmitStatus("starting", false, false, null);

        while (running)
        {
            Thread.Sleep(200);
        }

        Shutdown();
        return 0;
    }

    private static void RegisterCallbacks()
    {
        messageHandle = Connector.RegisterMessageCallback(MessageCallback);
        statusHandle = Connector.RegisterStatusUpdateCallback(StatusCallback);
        ballHandle = Connector.RegisterBallDataCallback(BallCallback);
        clubHandle = Connector.RegisterClubDataCallback(ClubCallback);
    }

    private static void UnregisterCallbacks()
    {
        Connector.UnregisterMessageCallback(messageHandle);
        Connector.UnregisterStatusUpdateCallback(statusHandle);
        Connector.UnregisterBallDataCallback(ballHandle);
        Connector.UnregisterClubDataCallback(clubHandle);
    }

    private static void StartConnect()
    {
        int rc = Connector.Connect(Identifier);
        Emit("{\"type\":\"connect\",\"ok\":" + (rc == 0 ? "true" : "false") + ",\"code\":" + rc.ToString(CultureInfo.InvariantCulture) + "}");
        if (rc == 0)
        {
            TryReady();
        }
    }

    private static void Reconnect()
    {
        try { Connector.Disconnect(); } catch { }
        connected = false;
        UnregisterCallbacks();
        RegisterCallbacks();
        StartConnect();
        EmitStatus("reconnecting", false, false, null);
    }

    private static void TryReady()
    {
        if ((DateTime.UtcNow - lastReadySent).TotalMilliseconds < 400) return;
        lastReadySent = DateTime.UtcNow;
        try
        {
            Connector.UpdateGameData(SimStatus.ReadyForShot, ClubType.DR, ClubHandedness.Right, "", "");
        }
        catch (Exception ex)
        {
            EmitLog("UpdateGameData failed: " + ex.Message);
        }
    }

    private static void ReadStdin()
    {
        string line;
        while (running && (line = Console.ReadLine()) != null)
        {
            string cmd = line.Trim();
            if (cmd.Length == 0) continue;
            if (cmd.IndexOf("reconnect", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                Reconnect();
            }
            else if (cmd.IndexOf("shotReceived", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                try { Connector.UpdateGameData(SimStatus.ShotReceived, ClubType.DR, ClubHandedness.Right, "", ""); }
                catch { }
                TryReady();
            }
            else if (cmd.IndexOf("ready", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                TryReady();
            }
            else if (cmd.IndexOf("quit", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                running = false;
            }
        }
        running = false;
    }

    private static void OnMessage(IntPtr data, int length)
    {
        string msg = ReadUtf8(data, length);
        Emit("{\"type\":\"message\",\"raw\":" + JsonString(msg) + "}");
        HandleStatusJson(msg, false);
    }

    private static void OnStatus(IntPtr data, int length)
    {
        string msg = ReadUtf8(data, length);
        Emit("{\"type\":\"statusUpdate\",\"raw\":" + JsonString(msg) + "}");
        HandleStatusJson(msg, true);
    }

    private static void HandleStatusJson(string msg, bool fromStatus)
    {
        if (string.IsNullOrEmpty(msg)) return;
        string upper = msg.ToUpperInvariant();
        bool readyNow =
            ContainsTrue(msg, "launchMonitorIsReadyForShot") ||
            upper.IndexOf("READY FOR SHOT", StringComparison.Ordinal) >= 0;
        if (upper.IndexOf("FINDING BALL", StringComparison.Ordinal) >= 0 ||
            upper.IndexOf("NOT READY", StringComparison.Ordinal) >= 0)
        {
            readyNow = false;
        }
        if (readyNow) ready = true;
        else if (upper.IndexOf("FINDING BALL", StringComparison.Ordinal) >= 0 ||
                 upper.IndexOf("NOT READY", StringComparison.Ordinal) >= 0)
        {
            ready = false;
        }
        bool waiting =
            upper.IndexOf("WAITING FOR CONNECTION", StringComparison.Ordinal) >= 0 ||
            upper.IndexOf("VALIDATING", StringComparison.Ordinal) >= 0;
        bool looksDisconnected =
            upper.IndexOf("DISCONNECTED", StringComparison.Ordinal) >= 0 ||
            msg.IndexOf("\"connected\":false", StringComparison.OrdinalIgnoreCase) >= 0;
        bool looksConnected =
            !waiting && (
                upper.IndexOf("CONNECTED", StringComparison.Ordinal) >= 0 ||
                msg.IndexOf("\"connected\":true", StringComparison.OrdinalIgnoreCase) >= 0 ||
                readyNow
            );

        if (looksDisconnected || waiting) connected = false;
        else if (looksConnected) connected = true;

        EmitStatus(connected ? "connected" : "waiting", connected, ready, msg);
        if (connected) TryReady();
    }

    private static void OnBall(ConnectorBallData data)
    {
        StringBuilder sb = new StringBuilder();
        sb.Append("{\"type\":\"ball\"");
        sb.Append(",\"shotNumber\":").Append(data.ShotNumber.ToString(CultureInfo.InvariantCulture));
        sb.Append(",\"ballSpeedMs\":").Append(Num(data.BallSpeed));
        sb.Append(",\"launchDirectionDeg\":").Append(Num(data.LaunchDirection));
        sb.Append(",\"launchAngleDeg\":").Append(Num(data.LaunchAngle));
        sb.Append(",\"totalSpinRpm\":").Append(Num(data.TotalSpin));
        sb.Append(",\"spinAxisDeg\":").Append(Num(data.SpinAxis));
        sb.Append(",\"backSpinRpm\":").Append(Num(data.BackSpin));
        sb.Append(",\"sideSpinRpm\":").Append(Num(data.SideSpin));
        sb.Append("}");
        Emit(sb.ToString());
        try { Connector.UpdateGameData(SimStatus.ShotReceived, ClubType.DR, ClubHandedness.Right, "", ""); }
        catch { }
    }

    private static void OnClub(ConnectorClubData data)
    {
        StringBuilder sb = new StringBuilder();
        sb.Append("{\"type\":\"club\"");
        sb.Append(",\"shotNumber\":").Append(data.ShotNumber.ToString(CultureInfo.InvariantCulture));
        sb.Append(",\"clubSpeedMs\":").Append(Num(data.ClubSpeed));
        sb.Append(",\"faceAngleDeg\":").Append(Num(data.FaceAngle));
        sb.Append(",\"swingPathDeg\":").Append(Num(data.SwingPath));
        sb.Append(",\"attackAngleDeg\":").Append(Num(data.AttackAngle));
        sb.Append(",\"dynamicLoftDeg\":").Append(Num(data.DynamicLoft));
        sb.Append(",\"lieDeg\":").Append(Num(data.Lie));
        sb.Append("}");
        Emit(sb.ToString());
    }

    private static void EmitStatus(string state, bool isConnected, bool ready, string raw)
    {
        StringBuilder sb = new StringBuilder();
        sb.Append("{\"type\":\"status\"");
        sb.Append(",\"state\":").Append(JsonString(state));
        sb.Append(",\"connected\":").Append(isConnected ? "true" : "false");
        sb.Append(",\"ready\":").Append(ready ? "true" : "false");
        if (raw != null) sb.Append(",\"raw\":").Append(JsonString(raw));
        sb.Append("}");
        Emit(sb.ToString());
    }

    private static void EmitLog(string text)
    {
        Emit("{\"type\":\"log\",\"text\":" + JsonString(text) + "}");
    }

    private static void Emit(string json)
    {
        lock (WriteLock)
        {
            Console.WriteLine(json);
            Console.Out.Flush();
        }
    }

    private static void Shutdown()
    {
        running = false;
        try { Connector.Disconnect(); } catch { }
        try { UnregisterCallbacks(); } catch { }
    }

    private static string ReadUtf8(IntPtr data, int length)
    {
        if (data == IntPtr.Zero || length <= 0) return "";
        byte[] bytes = new byte[length];
        Marshal.Copy(data, bytes, 0, length);
        int n = length;
        if (n > 0 && bytes[n - 1] == 0) n--;
        return Encoding.UTF8.GetString(bytes, 0, n);
    }

    private static bool ContainsTrue(string json, string key)
    {
        string needle = "\"" + key + "\":true";
        return json.Replace(" ", "").IndexOf(needle, StringComparison.OrdinalIgnoreCase) >= 0;
    }

    private static string Num(double value)
    {
        if (double.IsNaN(value) || double.IsInfinity(value)) return "0";
        return value.ToString("G17", CultureInfo.InvariantCulture);
    }

    private static string JsonString(string value)
    {
        if (value == null) return "null";
        StringBuilder sb = new StringBuilder(value.Length + 2);
        sb.Append('"');
        for (int i = 0; i < value.Length; i++)
        {
            char c = value[i];
            if (c == '"' || c == '\\') { sb.Append('\\'); sb.Append(c); }
            else if (c == '\n') sb.Append("\\n");
            else if (c == '\r') sb.Append("\\r");
            else if (c == '\t') sb.Append("\\t");
            else if (c < 32) sb.Append("\\u").Append(((int)c).ToString("x4"));
            else sb.Append(c);
        }
        sb.Append('"');
        return sb.ToString();
    }
}

internal static class Connector
{
    private const string DLLPath = "ProTeeConnector.dll";

    [DllImport(DLLPath, CallingConvention = CallingConvention.Cdecl)]
    public static extern int Connect(string identifier);

    [DllImport(DLLPath, CallingConvention = CallingConvention.Cdecl)]
    public static extern int Disconnect();

    [DllImport(DLLPath, CallingConvention = CallingConvention.Cdecl)]
    public static extern void UpdateGameData(SimStatus status, ClubType currentClub, ClubHandedness currentHandedness, string playerName, string playerEmail);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    public delegate void MessageCallback(IntPtr data, int length);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    public delegate void BallDataCallback(ConnectorBallData data);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    public delegate void ClubDataCallback(ConnectorClubData data);

    [DllImport(DLLPath, CallingConvention = CallingConvention.Cdecl)]
    public static extern int RegisterMessageCallback(MessageCallback callback);

    [DllImport(DLLPath, CallingConvention = CallingConvention.Cdecl)]
    public static extern void UnregisterMessageCallback(int handle);

    [DllImport(DLLPath, CallingConvention = CallingConvention.Cdecl)]
    public static extern int RegisterStatusUpdateCallback(MessageCallback callback);

    [DllImport(DLLPath, CallingConvention = CallingConvention.Cdecl)]
    public static extern void UnregisterStatusUpdateCallback(int handle);

    [DllImport(DLLPath, CallingConvention = CallingConvention.Cdecl)]
    public static extern int RegisterBallDataCallback(BallDataCallback callback);

    [DllImport(DLLPath, CallingConvention = CallingConvention.Cdecl)]
    public static extern void UnregisterBallDataCallback(int handle);

    [DllImport(DLLPath, CallingConvention = CallingConvention.Cdecl)]
    public static extern int RegisterClubDataCallback(ClubDataCallback callback);

    [DllImport(DLLPath, CallingConvention = CallingConvention.Cdecl)]
    public static extern void UnregisterClubDataCallback(int handle);
}

[StructLayout(LayoutKind.Sequential)]
internal struct ConnectorBallData
{
    public int ShotNumber;
    public double BallSpeed;
    public double LaunchDirection;
    public double LaunchAngle;
    public double TotalSpin;
    public double SpinAxis;
    public double BackSpin;
    public double SideSpin;
}

[StructLayout(LayoutKind.Sequential)]
internal struct ConnectorClubData
{
    public int ShotNumber;
    public double ClubSpeed;
    public double FaceAngle;
    public double SwingPath;
    public double AttackAngle;
    public double DynamicLoft;
    public double Lie;
    public double HorizontalImpactPoint;
    public double VerticalImpactPoint;
}

internal enum SimStatus
{
    NotReady = 0,
    ReadyForShot = 1,
    ShotReceived = 2
}

internal enum ClubType
{
    None = 0,
    PT = 1,
    DR = 30
}

internal enum ClubHandedness
{
    None = 0,
    Right = 1,
    Left = 2
}
