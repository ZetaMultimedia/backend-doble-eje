import { rateLimit } from "express-rate-limit";

const FIFTEEN_MINUTES = 15 * 60 * 1000;

// Limits brute force on login and register. Each call creates an independent
// limiter with its own counter.
function createAuthRateLimiter(limit = Number(process.env.AUTH_RATE_LIMIT_MAX) || 10) {
	return rateLimit({
		windowMs: FIFTEEN_MINUTES,
		limit,
		standardHeaders: "draft-8",
		legacyHeaders: false,
		message: {
			message: "Demasiados intentos. Probá de nuevo en unos minutos.",
		},
	});
}

export { createAuthRateLimiter };
