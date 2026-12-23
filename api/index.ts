import type { USER_ROLE } from "../src/models/user.model.js";
import app from "../src/app.js";

declare global {
	namespace Express {
		interface Request {
			user?: {
				id: string;
				email: string;
				role: USER_ROLE;
			};
		}
	}
}

export default app;
