import { AuthUtil } from "src/modules/auth/utils/auth.util";

describe("AuthUtil", () => {
    describe("hashPassword", () => {
        it("should hash a password", async () => {
            const password = "Password123";

            const hash = await AuthUtil.hashPassword(password);

            expect(hash).toBeDefined();
            expect(hash).not.toEqual(password);
        });
    });

    describe("verifyPassword", () => {
        it("should verify a correct password", async () => {
            const password = "Password123";
            const hash = await AuthUtil.hashPassword(password);

            const isValid = await AuthUtil.verifyPassword(hash, password);

            expect(isValid).toBe(true);
        });

        it("should not verify an incorrect password", async () => {
            const password = "Password123";
            const wrongPassword = "WrongPassword";
            const hash = await AuthUtil.hashPassword(password);

            const isValid = await AuthUtil.verifyPassword(hash, wrongPassword);

            expect(isValid).toBe(false);
        });
    });
});