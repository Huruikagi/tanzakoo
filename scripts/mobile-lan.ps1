# PowerShell 7. Keep the private key in this process and the launcher's pipe.
using namespace System.Security.Cryptography
using namespace System.Security.Cryptography.X509Certificates

$ErrorActionPreference = 'Stop'
$profiles = @(Get-NetConnectionProfile | Where-Object {
    $_.NetworkCategory -eq 'Private' -and $_.IPv4Connectivity -in 'LocalNetwork','Internet'
})
$addresses = @(foreach ($profile in $profiles) {
    Get-NetIPAddress -InterfaceIndex $profile.InterfaceIndex -AddressFamily IPv4 -AddressState Preferred |
        Where-Object { -not $_.SkipAsSource -and $_.IPAddress -match '^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)' }
})
if ($addresses.Count -ne 1) {
    throw 'Connect to one trusted Private IPv4 network before starting LAN mode.'
}

$ip = $addresses[0]
$dnsName = [System.Net.Dns]::GetHostName().Split('.')[0].ToLowerInvariant() + '.local'
$key = [RSA]::Create(2048)
try {
    $request = [CertificateRequest]::new("CN=$dnsName", $key, [HashAlgorithmName]::SHA256, [RSASignaturePadding]::Pkcs1)
    $names = [SubjectAlternativeNameBuilder]::new()
    $names.AddDnsName($dnsName)
    $names.AddIpAddress([ipaddress]$ip.IPAddress)
    $request.CertificateExtensions.Add($names.Build())
    $uses = [OidCollection]::new()
    $null = $uses.Add([Oid]::new("1.3.6.1.5.5.7.3.1"))
    $request.CertificateExtensions.Add([X509EnhancedKeyUsageExtension]::new($uses, $false))
    $request.CertificateExtensions.Add([X509BasicConstraintsExtension]::new($false, $false, 0, $true))
    $now = [DateTimeOffset]::UtcNow
    $certificate = $request.CreateSelfSigned($now.AddMinutes(-5), $now.AddDays(30))
    try {
        @{
            host = $dnsName
            ip = $ip.IPAddress
            prefix = [int]$ip.PrefixLength
            cert = $certificate.ExportCertificatePem()
            key = $key.ExportPkcs8PrivateKeyPem()
        } | ConvertTo-Json -Compress
    } finally {
        $certificate.Dispose()
    }
} finally {
    $key.Dispose()
}
