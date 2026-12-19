param([Parameter(Mandatory=$true)][string]$Directory, [Parameter(Mandatory=$true)][string]$SignTool)
$ErrorActionPreference = 'Stop'
$owner = [Security.Principal.WindowsIdentity]::GetCurrent().Name
& icacls.exe $Directory /inheritance:r /grant:r "${owner}:(OI)(CI)F" | Out-Null
$rsa = [Security.Cryptography.RSA]::Create(2048)
function New-FixtureCertificate($key) {
    $request = [Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=Desktop Fixture,O=Desktop Fixture,C=CN', $key, [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
    $request.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($false,$false,0,$true))
    $request.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new([Security.Cryptography.X509Certificates.X509KeyUsageFlags]::DigitalSignature,$true))
    $oids = [Security.Cryptography.OidCollection]::new()
    $oids.Add([Security.Cryptography.Oid]::new('1.3.6.1.5.5.7.3.3')) | Out-Null
    $request.CertificateExtensions.Add([Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension]::new($oids,$true))
    return $request.CreateSelfSigned([DateTimeOffset]::UtcNow.AddMinutes(-5),[DateTimeOffset]::UtcNow.AddDays(1))
}
$certificate = New-FixtureCertificate $rsa
$reissued = New-FixtureCertificate $rsa
$password = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
[IO.File]::WriteAllBytes((Join-Path $Directory 'certificate.der'), $certificate.RawData)
foreach ($pair in @(@('fixed.pfx',$certificate),@('reissued.pfx',$reissued))) {
    [IO.File]::WriteAllBytes((Join-Path $Directory $pair[0]), $pair[1].Export([Security.Cryptography.X509Certificates.X509ContentType]::Pfx,$password))
}
$rows = @(
    @('good','0.1.0-beta.9','com.weixintech.xinzhi.desktop.beta','beta','win32','x64','心织 Beta','fixed.pfx'),
    @('old','0.1.0-beta.8','com.weixintech.xinzhi.desktop.beta','beta','win32','x64','心织 Beta','fixed.pfx'),
    @('product','0.1.0-beta.9','com.example.another','beta','win32','x64','Another Product','fixed.pfx'),
    @('channel','0.1.0-beta.9','com.weixintech.xinzhi.desktop.prod','prod','win32','x64','心织','fixed.pfx'),
    @('arch','0.1.0-beta.9','com.weixintech.xinzhi.desktop.beta','beta','win32','arm64','心织 Beta','fixed.pfx'),
    @('reissued','0.1.0-beta.9','com.weixintech.xinzhi.desktop.beta','beta','win32','x64','心织 Beta','reissued.pfx')
)
foreach ($row in $rows) {
    $stamp = 'XinzhiRelease/v1;'+$row[2]+';weixintech-xinzhi-desktop-'+$row[3]+';'+$row[3]+';nightly;'+$row[4]+';'+$row[5]+';'+$row[1]
    $source = 'using System.Reflection; [assembly:AssemblyProduct("'+$row[6]+'")] [assembly:AssemblyInformationalVersion("'+$row[1]+'")] [assembly:AssemblyDescription("'+$stamp+'")] class Probe { static int Main() { return 0; } }'
    $file = Join-Path $Directory ($row[0]+'.exe')
    [IO.File]::WriteAllText((Join-Path $Directory ($row[0]+'.cs')), $source)
    & "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /target:exe /platform:x64 "/out:$file" (Join-Path $Directory ($row[0]+'.cs'))
    if ($LASTEXITCODE -ne 0) { throw 'Fixture compiler failed' }
    $null = & $SignTool sign /fd sha256 /f (Join-Path $Directory $row[7]) /p $password $file 2>&1
    if ($LASTEXITCODE -ne 0) { throw 'Fixture signing failed' }
}
$bytes = [IO.File]::ReadAllBytes((Join-Path $Directory 'good.exe'))
$bytes[1024] = $bytes[1024] -bxor 1
[IO.File]::WriteAllBytes((Join-Path $Directory 'corrupt.exe'), $bytes)
$certificate.Dispose(); $reissued.Dispose(); $rsa.Dispose()
