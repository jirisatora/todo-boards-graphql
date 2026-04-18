import { randomBytes } from "crypto";

export class GeneratorUtil {
    public static generateRandomToken(length: number = 32): string {
        return randomBytes(length).toString("hex");
    }
}