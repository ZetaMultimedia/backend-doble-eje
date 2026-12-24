import cookieParser from "cookie-parser";
import "./types/express.js";
import cors from "cors";
import express, { NextFunction, Request, Response } from "express";
import helmet from "helmet";
import { connectDB } from "./config/connectDb.js";
import { authRouter } from "./routes/auth.router.js";
import { categoryRouter } from "./routes/category.router.js";
import { chatbotRouter } from "./routes/chatbot.router.js";
import { contactRouter } from "./routes/contact.router.js";
import { orderRouter } from "./routes/order.router.js";
import { couponRouter } from "./routes/coupon.router.js";
import { productRouter } from "./routes/product.router.js";
import { userRouter } from "./routes/user.router.js";
import { zoneRouter } from "./routes/zone.router.js";
import { kitRouter } from "./routes/kit.router.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { metricsRouter } from "./routes/metrics.router.js";
import { receiptRouter } from "./routes/receipt.router.js";
import { notificationRouter } from "./routes/notification.router.js";
import { featureAccessRouter } from "./routes/featureAccess.router.js";
import { maintenanceRouter } from "./routes/maintenance.router.js";
import { businessHoursRouter } from "./routes/businessHours.router.js";

const app = express();
const localFrontendUrl = "http://localhost:5173";
const configuredFrontendUrls = (process.env.FRONTEND_URL ?? "")
	.split(",")
	.map((origin) => origin.trim())
	.filter(Boolean);
const allowedOrigins = new Set(
	[localFrontendUrl, ...configuredFrontendUrls]
		.map((origin) => origin.replace(/\/$/, "")),
);

// Vercel sits behind a proxy; needed so the rate limiter sees the real client IP.
app.set("trust proxy", 1);
app.use(helmet());
app.use(express.json({ limit: "100kb" }));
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
app.use("/api/coupons", couponRouter);
app.use("/api/categories", categoryRouter);
app.use("/api/orders", receiptRouter);
app.use("/api/orders", orderRouter);
app.use("/api/users", userRouter);
app.use("/api/zones", zoneRouter);
app.use("/api/contact", contactRouter);
app.use("/api/chatbot", chatbotRouter);
app.use("/api/kits", kitRouter);
app.use("/api/metrics", metricsRouter);
app.use("/api/notifications", notificationRouter);
app.use("/api/features", featureAccessRouter);
app.use("/api/maintenance", maintenanceRouter);
app.use("/api/business-hours", businessHoursRouter);
app.use((_req: Request, res: Response) => {
	res.status(404).json({ message: "Ruta no encontrada" });
});
app.use(errorHandler);
export default app;
