// build: APK / IPA / EXE / MSI / AppImage / DMG. What is read locally is stated; what is not is marked "not confirmed".
//   APK: entry names from the zip (AndroidManifest.xml present) and, when aapt/aapt2 is on PATH, package, version, SDK, permissions.
//   IPA: Info.plist present in the zip.  EXE/MSI/DLL: Authenticode signature + version info through PowerShell.  Others: name, size, sha256.
import '../mcp/lib/hide-windows.cjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { run, must, emptyFacts, writeFacts, zipNames, ToolMissing } from './_lib.mjs';

const sha256 = (file) => new Promise((res, rej) => { const h = crypto.createHash('sha256'); fs.createReadStream(file).on('data', (d) => h.update(d)).on('error', rej).on('end', () => res(h.digest('hex'))); });

const PS = `$f=$env:NJQA_FILE;$s=Get-AuthenticodeSignature -LiteralPath $f;$v=(Get-Item -LiteralPath $f).VersionInfo;
[pscustomobject]@{signature=[string]$s.Status;message=$s.StatusMessage;subject=$s.SignerCertificate.Subject;thumbprint=$s.SignerCertificate.Thumbprint;
 file_version=$v.FileVersion;product_version=$v.ProductVersion;product=$v.ProductName;company=$v.CompanyName;description=$v.FileDescription}|ConvertTo-Json -Compress`;

async function aapt(file) {
  for (const tool of ['aapt', 'aapt2']) {
    try {
      const r = await run(tool, ['dump', 'badging', file], { tool, timeout: 60000 });
      if (r.code === 0) return r.stdout;
    } catch (e) { if (!(e instanceof ToolMissing)) throw e; }
  }
  return null;
}

export async function extract(uri, outDir) {
  must(uri);
  const ext = path.extname(uri).toLowerCase();
  const f = emptyFacts('build');
  const size = fs.statSync(uri).size;
  f.meta = { name: path.basename(uri), format: ext.slice(1) || '?', size, sha256: await sha256(uri) };
  f.files = [path.basename(uri)];
  const note = (t) => (f.meta.notes = [...(f.meta.notes || []), t]);

  if (ext === '.apk' || ext === '.ipa' || ext === '.aab') {
    const names = zipNames(uri);
    f.meta.entries = names.length;
    if (ext === '.apk') {
      f.meta.has_manifest = names.includes('AndroidManifest.xml');
      f.meta.dex_files = names.filter((n) => /^classes\d*\.dex$/.test(n)).length;
      f.meta.signed = names.some((n) => /^META-INF\/.+\.(RSA|DSA|EC)$/i.test(n)) ? 'v1 signature block present' : 'no v1 signature block (a v2/v3 signature is not visible without apksigner: not confirmed)';
      if (!f.meta.has_manifest) f.risks.push('AndroidManifest.xml is missing: not a valid APK');
      const out = await aapt(uri);
      if (out) {
        const g = (re) => (out.match(re) || [])[1];
        f.meta.package = g(/package: name='([^']+)'/); f.meta.version_name = g(/versionName='([^']*)'/); f.meta.version_code = g(/versionCode='([^']*)'/);
        f.meta.min_sdk = g(/sdkVersion:'(\d+)'/); f.meta.target_sdk = g(/targetSdkVersion:'(\d+)'/);
        for (const m of out.matchAll(/uses-permission(?:-sdk-23)?: name='([^']+)'/g)) f.entities.push({ id: m[1], kind: 'permission' });
        const act = g(/launchable-activity: name='([^']+)'/); if (act) f.screens.push({ id: act, name: act, type: 'launcher activity' });
      } else note('aapt/aapt2 not found on PATH: package, version, SDK levels and permissions are not confirmed (the manifest is binary XML)');
    } else if (ext === '.ipa') {
      f.meta.has_info_plist = names.some((n) => /^Payload\/[^/]+\.app\/Info\.plist$/.test(n));
      note('IPA contents are read by name only: bundle id, version and entitlements are not confirmed');
      if (!f.meta.has_info_plist) f.risks.push('Payload/*.app/Info.plist is missing: not a valid IPA');
    } else note('AAB is listed by name only: not confirmed');
  } else if (['.exe', '.msi', '.dll', '.msix'].includes(ext)) {
    if (process.platform !== 'win32') note('signature and version info are read with PowerShell on Windows only: not confirmed');
    else {
      const r = await run('powershell', ['-NoProfile', '-NonInteractive', '-Command', PS], { env: { NJQA_FILE: path.resolve(uri) }, tool: 'powershell', timeout: 60000 });
      if (r.code !== 0) throw new Error(`PowerShell could not read the file: ${r.stderr.trim().slice(0, 200)}`);
      Object.assign(f.meta, JSON.parse(r.stdout));
      if (f.meta.signature !== 'Valid') f.risks.push(`signature status: ${f.meta.signature}${f.meta.message ? ` (${f.meta.message})` : ''}`);
    }
  } else if (['.appimage', '.dmg', '.pkg', '.deb', '.rpm'].includes(ext)) {
    note(`${ext.slice(1)} is not opened here: only name, size and sha256 are known; version, permissions and signature are not confirmed`);
  } else throw new Error(`unknown build type "${ext}": expected apk, ipa, exe, msi, appimage or dmg`);

  f.summary = `${f.meta.name}: ${(size / 1048576).toFixed(1)} MB${f.meta.package ? `, ${f.meta.package} ${f.meta.version_name || ''}` : ''}${f.meta.signature ? `, signature ${f.meta.signature}` : ''}${f.meta.product_version ? `, version ${f.meta.product_version}` : ''}${f.meta.notes ? ' (some facts not confirmed)' : ''}`;
  return writeFacts(outDir, f);
}
