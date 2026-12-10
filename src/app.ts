import cors from "cors";
import express, { NextFunction, Request, Response } from "express";
import { connectDB } from "./config/connectDb.js";
import { categoryRouter } from "./routes/category.router.js";
import { orderRouter } from "./routes/order.router.js";

const app = express();
const localFrontendUrl = "http://localhost:5173";
const configuredFrontendUrl = process.env.FRONTEND_URL ?? process.env.APP_URL;
const allowedOrigins = new Set(
	[localFrontendUrl, configuredFrontendUrl]
		.filter((origin): origin is string => Boolean(origin))
		.map((origin) => origin.replace(/\/$/, "")),
);

app.use(express.json());
app.use(
	cors({
		origin: (origin, callback) => {
			if (!origin || allowedOrigins.has(origin.replace(/\/$/, ""))) {
				return callback(null, true);
			}
			return callback(new Error("Origen no permitido por CORS"));
		},
	}),
);
// En Vercel una instancia puede atender varias solicitudes. connectDB reutiliza
// la misma conexión y evita abrir una conexión nueva en cada invocación.
app.use(async (_req: Request, res: Response, next: NextFunction) => {
	try {
		await connectDB();
		next();
	} catch {
		res.status(503).json({ message: "Base de datos no disponible" });
	}
});

app.get("/health", (_req, res) => {
	res.status(200).json({ status: "ok" });
});

app.use("/order", orderRouter);
app.use("/api/categories", categoryRouter);
export default app;
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { NextFunction, Request, Response } from "express";
import helmet from "helmet";
import { connectDB } from "./config/connectDb.js";
import { authRouter } from "./routes/auth.router.js";
import { orderRouter } from "./routes/order.router.js";
import { productRouter } from "./routes/product.router.js";
import { userRouter } from "./routes/user.router.js";
import { errorHandler } from "./middleware/errorHandler.js";

const app = express();
const localFrontendUrl = "http://localhost:5173";
const configuredFrontendUrl = process.env.FRONTEND_URL ?? process.env.APP_URL;
const allowedOrigins = new Set(
	[localFrontendUrl, configuredFrontendUrl]
		.filter((origin): origin is string => Boolean(origin))
		.map((origin) => origin.replace(/\/$/, "")),
);

// Vercel sits behind a proxy; needed so the rate limiter sees the real client IP.
app.set("trust proxy", 1);
app.use(helmet());
app.use(express.json());
app.use(cookieParser());
app.use(
	cors({
		origin: (origin, callback) => {
			if (!origin || allowedOrigins.has(origin.replace(/\/$/, ""))) {
				return callback(null, true);
			}
			return callback(new Error("Origen no permitido por CORS"));
		},
		// Required so the browser sends and stores the session cookie.
		credentials: true,
	}),
);
// En Vercel una instancia puede atender varias solicitudes. connectDB reutiliza
// la misma conexión y evita abrir una conexión nueva en cada invocación.
app.use(async (_req: Request, res: Response, next: NextFunction) => {
	try {
		await connectDB();
		next();
	} catch {
		res.status(503).json({ message: "Base de datos no disponible" });
	}
});

app.get("/health", (_req, res) => {
	res.status(200).json({ status: "ok" });
});

app.use("/api/auth", authRouter);
app.use("/api/products", productRouter);
app.use("/order", orderRouter);
app.use("/api/users", userRouter);
app.use(errorHandler);
export default app;
