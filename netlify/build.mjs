import { cp, mkdir, readdir } from 'node:fs/promises';
await mkdir('public', { recursive:true });
for (const file of await readdir('.')) {
  if (file.endsWith('.html') || file.endsWith('.svg') || file.endsWith('.png') || file.endsWith('.ico')) {
    await cp(file, 'public/' + file);
  }
}
for (const directory of ['css','js']) await cp(directory, 'public/' + directory, { recursive:true });
