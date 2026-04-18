import * as argon2 from 'argon2';

export class AuthUtil {
    public static async hashPassword(password: string): Promise<string> {
        return await argon2.hash(password, {
            type: argon2.argon2id,
            memoryCost: 19456, // 19 MB
            timeCost: 2,
            parallelism: 1
        });
    }

    public static async verifyPassword(hash: string, password: string): Promise<boolean> {
        return await argon2.verify(hash, password);
    }
}