import sharp from 'sharp'
import {readFileSync,writeFileSync} from 'node:fs'
const dir='public/icons/'
const logo=readFileSync(dir+'logo.svg','utf8')
const ink=logo.replace(/<rect width="64".*?\/>/,'')
const adaptive=ink.replace('0 0 64 64','-16 -16 96 96')
writeFileSync(dir+'adaptive-foreground.svg',adaptive)
writeFileSync(dir+'adaptive-background.svg','<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="#086b63"/></svg>')
writeFileSync(dir+'dark.svg',logo.replace('#086B63','#82e4c9').replaceAll('white','#064e48'))
for(const [file,size,svg] of [['app-192',192,logo],['app-512',512,logo],['maskable',512,adaptive.replace('><g','><rect x="-16" y="-16" width="96" height="96" fill="#086B63"/><g')],['badge',96,ink]])await sharp(Buffer.from(svg)).resize(size).png().toFile(dir+file+'.png')
