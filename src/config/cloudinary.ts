import { v2 as cloudinary } from "cloudinary";
import dotenv from "dotenv";

dotenv.config();

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

const CLOUDINARY_FOLDER =
	process.env.CLOUDINARY_FOLDER ??
	`doble-eje/${process.env.NODE_ENV ?? "development"}/products`;
const MAX_IMAGE_SIZE_MB = Number(process.env.MAX_IMAGE_SIZE_MB) || 5;

export { cloudinary, CLOUDINARY_FOLDER, MAX_IMAGE_SIZE_MB };

