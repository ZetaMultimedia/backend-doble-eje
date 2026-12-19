import type { Response } from "express";

function sendSuccess<T>(
  res: Response,
  statusCode: number,
  message: string,
  data?: T,
) {
  return res
    .status(statusCode)
    .json(data === undefined ? { message } : { message, data });
}

function sendError(res: Response, statusCode: number, message: string) {
  return res.status(statusCode).json({ message });
}

export { sendError, sendSuccess };
