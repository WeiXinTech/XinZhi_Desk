$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Import-Module "$PSHOME/Modules/Microsoft.PowerShell.Security/Microsoft.PowerShell.Security.psd1" -ErrorAction Stop
Import-Module "$PSHOME/Modules/Microsoft.PowerShell.Utility/Microsoft.PowerShell.Utility.psd1" -ErrorAction Stop
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Security.Cryptography.X509Certificates;

// Application-local trust: the Windows provider still verifies the PE digest and signature.
// No certificate is added to a user or machine store, and no trust error is ignored.
public static class DesktopFixedSignature {
    [StructLayout(LayoutKind.Sequential)] struct EngineConfig {
        public uint size; public IntPtr root, trust, other; public uint count; public IntPtr stores;
        public uint flags, timeout, maximum, cycles; public IntPtr exclusiveRoot, exclusivePeople; public uint exclusiveFlags;
    }
    [StructLayout(LayoutKind.Sequential)] struct Usage { public uint count; public IntPtr identifiers; }
    [StructLayout(LayoutKind.Sequential)] struct UsageMatch { public uint type; public Usage usage; }
    [StructLayout(LayoutKind.Sequential)] struct ChainParameters {
        public uint size; public UsageMatch requested, issuance; public uint timeout;
        public int checkFreshness; public uint freshness; public IntPtr resync, strong; public uint strongFlags;
    }
    [StructLayout(LayoutKind.Sequential)] struct ChainInfo {
        public uint size; public IntPtr engine, parameters; public uint flags; public IntPtr reserved;
    }
    [StructLayout(LayoutKind.Sequential)] struct Policy {
        public uint size; public IntPtr signer, counterSigner, callback, argument;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct FileInfo {
        public uint size; [MarshalAs(UnmanagedType.LPWStr)] public string path; public IntPtr file, subject;
    }
    [StructLayout(LayoutKind.Sequential)] struct TrustData {
        public uint size; public IntPtr policyCallback, sipClient; public uint ui, revocation, choice;
        public IntPtr file; public uint action; public IntPtr state, url; public uint flags, context; public IntPtr signatures;
    }
    [DllImport("crypt32.dll", SetLastError = true)] static extern IntPtr CertOpenStore(IntPtr provider, uint encoding, IntPtr crypt, uint flags, IntPtr parameter);
    [DllImport("crypt32.dll", SetLastError = true)] static extern bool CertAddCertificateContextToStore(IntPtr store, IntPtr certificate, uint disposition, IntPtr context);
    [DllImport("crypt32.dll", SetLastError = true)] static extern bool CertCreateCertificateChainEngine(ref EngineConfig config, out IntPtr engine);
    [DllImport("crypt32.dll")] static extern void CertFreeCertificateChainEngine(IntPtr engine);
    [DllImport("crypt32.dll")] static extern bool CertCloseStore(IntPtr store, uint flags);
    [DllImport("wintrust.dll", ExactSpelling = true)] static extern uint WinVerifyTrust(IntPtr window, ref Guid action, ref TrustData data);

    static IntPtr Allocate<T>(T value) {
        IntPtr pointer = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(T)));
        Marshal.StructureToPtr(value, pointer, false);
        return pointer;
    }

    public static uint Verify(string path, byte[] anchor) {
        using (var certificate = new X509Certificate2(anchor)) {
            if (DateTime.Now < certificate.NotBefore || DateTime.Now > certificate.NotAfter) return 0x800B0101;
            IntPtr store = CertOpenStore(new IntPtr(2), 0, IntPtr.Zero, 0x2000, IntPtr.Zero);
            if (store == IntPtr.Zero) throw new InvalidOperationException("Cannot create private certificate store");
            IntPtr engine = IntPtr.Zero, usage = IntPtr.Zero, oid = IntPtr.Zero, parameters = IntPtr.Zero;
            IntPtr chain = IntPtr.Zero, policy = IntPtr.Zero, file = IntPtr.Zero;
            var data = new TrustData();
            var action = new Guid("fc451c16-ac75-11d1-b4b8-00c04fb66ea0");
            try {
                if (!CertAddCertificateContextToStore(store, certificate.Handle, 4, IntPtr.Zero)) throw new InvalidOperationException("Cannot set private trust anchor");
                var config = new EngineConfig { size = (uint)Marshal.SizeOf(typeof(EngineConfig)), exclusiveRoot = store, flags = 0x2004 };
                if (!CertCreateCertificateChainEngine(ref config, out engine)) throw new InvalidOperationException("Cannot create private chain engine");
                oid = Marshal.StringToHGlobalAnsi("1.3.6.1.5.5.7.3.3");
                usage = Marshal.AllocHGlobal(IntPtr.Size);
                Marshal.WriteIntPtr(usage, oid);
                parameters = Allocate(new ChainParameters { size = (uint)Marshal.SizeOf(typeof(ChainParameters)), requested = new UsageMatch { usage = new Usage { count = 1, identifiers = usage } } });
                chain = Allocate(new ChainInfo { size = (uint)Marshal.SizeOf(typeof(ChainInfo)), engine = engine, parameters = parameters, flags = 0x2004 });
                policy = Allocate(new Policy { size = (uint)Marshal.SizeOf(typeof(Policy)), signer = chain });
                file = Allocate(new FileInfo { size = (uint)Marshal.SizeOf(typeof(FileInfo)), path = path });
                data = new TrustData { size = (uint)Marshal.SizeOf(typeof(TrustData)), policyCallback = policy, ui = 2, choice = 1, file = file, action = 1, flags = 0x3810 };
                return WinVerifyTrust(new IntPtr(-1), ref action, ref data);
            } finally {
                if (data.state != IntPtr.Zero) { data.action = 2; WinVerifyTrust(new IntPtr(-1), ref action, ref data); }
                if (file != IntPtr.Zero) { Marshal.DestroyStructure(file, typeof(FileInfo)); Marshal.FreeHGlobal(file); }
                foreach (IntPtr pointer in new[] { policy, chain, parameters, usage, oid }) if (pointer != IntPtr.Zero) Marshal.FreeHGlobal(pointer);
                if (engine != IntPtr.Zero) CertFreeCertificateChainEngine(engine);
                CertCloseStore(store, 0);
            }
        }
    }
}
'@
$anchor = [Convert]::FromBase64String($env:DSH_FIXED_SIGNATURE_CERTIFICATE)
$expected = $env:DSH_FIXED_SIGNATURE_SHA256
$files = $env:DSH_FIXED_SIGNATURE_FILES | ConvertFrom-Json
foreach ($file in $files) {
    $signature = Get-AuthenticodeSignature -LiteralPath $file
    $systemStatus = [string]$signature.Status
    $sha256 = $null
    $status = $systemStatus
    $nativeStatus = $null
    if ($null -ne $signature.SignerCertificate) {
        $hash = [System.Security.Cryptography.SHA256]::Create()
        try { $sha256 = [BitConverter]::ToString($hash.ComputeHash($signature.SignerCertificate.RawData)).Replace('-', '').ToLowerInvariant() }
        finally { $hash.Dispose() }
        if ($sha256 -eq $expected) {
            $nativeStatus = [DesktopFixedSignature]::Verify($file, $anchor)
            $status = if ($nativeStatus -eq 0) { 'Valid' } else { 'InvalidFixedSignature' }
        }
    }
    $version = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($file)
    [pscustomobject]@{
        path = $file; status = $status; systemStatus = $systemStatus; nativeStatus = $nativeStatus
        timestamped = ($null -ne $signature.TimeStamperCertificate); thumbprint = $signature.SignerCertificate.Thumbprint
        certificateSha256 = $sha256; productName = $version.ProductName; productVersion = $version.ProductVersion; releaseIdentity = $version.Comments
    } | ConvertTo-Json -Compress
}
