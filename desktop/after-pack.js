// Ícone e informações do .exe sem precisar do Windows/Wine (resedit é JavaScript puro).
const fs = require('fs'), path = require('path');
exports.default = async function (ctx) {
  if (ctx.electronPlatformName !== 'win32') return;
  const ResEdit = await import('resedit'), R = ResEdit.default || ResEdit;
  const { productFilename } = ctx.packager.appInfo;
  const exe = path.join(ctx.appOutDir, productFilename + '.exe');
  const data = fs.readFileSync(exe);
  const exeObj = R.NtExecutable.from(data, { ignoreCert: true });
  const res = R.NtExecutableResource.from(exeObj);
  const ico = R.Data.IconFile.from(fs.readFileSync(path.join(__dirname, 'build', 'icon.ico')));
  R.Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, ico.icons.map(i => i.data));
  const vi = R.Resource.VersionInfo.fromEntries(res.entries)[0];
  const v = ctx.packager.appInfo.version.split('.').map(Number);
  vi.setFileVersion(v[0], v[1], v[2], 0, 1033); vi.setProductVersion(v[0], v[1], v[2], 0, 1033);
  vi.setStringValues({ lang: 1033, codepage: 1200 }, {
    FileDescription: 'Seed Counter', ProductName: 'Seed Counter', CompanyName: 'Seed Counter',
    OriginalFilename: productFilename + '.exe', InternalName: 'SeedCounter', LegalCopyright: 'Seed Counter'
  });
  vi.outputToResourceEntries(res.entries);
  res.outputResource(exeObj);
  fs.writeFileSync(exe, Buffer.from(exeObj.generate()));
  console.log('  • ícone e versão gravados em', path.basename(exe));
};
