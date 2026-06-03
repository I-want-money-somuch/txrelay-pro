import type { Request, Response, NextFunction } from 'express';

export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const start = Date.now();
  const { method, path } = req;

  res.on('finish', () => {
    const duration = Date.now() - start;
    const { statusCode } = res;
    const level = statusCode >= 400 ? '⚠️' : '✅';
    console.log(`${level} ${method} ${path} ${statusCode} ${duration}ms`);
  });

  next();
}
