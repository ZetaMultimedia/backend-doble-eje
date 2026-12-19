// Archivos mínimos cuyos primeros bytes coinciden con cada formato permitido.
const png = Buffer.concat([
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
	Buffer.alloc(64, 1),
]);
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 2)]);
const webp = Buffer.concat([
	Buffer.from("RIFF", "ascii"),
	Buffer.from([0x10, 0x00, 0x00, 0x00]),
	Buffer.from("WEBP", "ascii"),
	Buffer.alloc(32, 3),
]);
const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n", "ascii");
const plainText = Buffer.from("esto no es una imagen", "utf8");

export { jpeg, pdf, plainText, png, webp };