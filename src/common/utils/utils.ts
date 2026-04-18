import { Request } from "express";

export class Utils {
    public static getClientIp(req: Request): string {
        const forwardedFor = req.headers['x-forwarded-for'];
        if (forwardedFor) {
            const ips = Array.isArray(forwardedFor) ? forwardedFor : forwardedFor.split(',');
            return ips[0].trim();
        }
        return req.ip || req.socket.remoteAddress || 'unknown';
    }
}