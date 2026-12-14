import fs from 'node:fs';
const read = name=>fs.readFileSync(name,'utf8');
let page = read('index.html');
const art = name => 'data:image/webp;base64,' + fs.readFileSync('assets/'+name+'.webp').toString('base64');
page = page.replace('<link rel="stylesheet" href="css/style.css">',()=>'<style>'+read('css/style.css')+'</style>')
  .replace('<script src="js/config.js"></script>',()=>'<script>'+read('js/config.js')+'</script>')
  .replace(/(?:\.\.\/)?assets\/(\w+)\.webp/g,(_, name)=>art(name));
// Embed modules in the import map. They use bare specifiers in this build.
const imports = {three:'data:text/javascript;base64,'+fs.readFileSync('vendor/three.js').toString('base64')};
for (const name of fs.readdirSync('js')) {
  if (name === 'config.js') continue;
  let code = read('js/'+name).replace(/from '\.\//g,"from 'table/");
  if (name==='main.js' && process.argv.includes('--debug')) code+='\nwindow.__lt = App;';
  imports['table/'+name]='data:text/javascript;base64,'+Buffer.from(code).toString('base64');
}
page=page.replace(/<script type="importmap">.*?<\/script>/,()=>'<script type="importmap">'+JSON.stringify({imports})+'</script>')
  .replace('<script type="module" src="js/main.js"></script>', '<script type="module">import "table/main.js";</script>');
page = page.replace('</head>',()=> '<!--\n'+read('LICENSE')+'\n'+read('vendor/three-LICENSE.txt')+'\n-->\n</head>');
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync('dist/liars-table.html',page);
