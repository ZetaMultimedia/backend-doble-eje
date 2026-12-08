import cors from "cors";
import express, { NextFunction, Request, Response } from "express";
import { connectDB } from "./config/connectDb.js";
import { orderRouter } from "./routes/order.router.js";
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
app.use("/api/users", userRouter);
app.use(errorHandler);
export default app;
