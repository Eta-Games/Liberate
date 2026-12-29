import sharp from 'sharp';
export const godotPhoto=data=>sharp(data).resize(640,360,{fit:'cover'}).jpeg({quality:80}).toBuffer();
