export class ValidationUtil {
    private static readonly emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    public static isValidEmail(email: string): boolean {
        return this.emailRegex.test(email);
    }

    public static containsUniqueChars(str: string, minUniqueChars: number): boolean {
        let uniqueChars = new Set();

        for (let char of str) {
            uniqueChars.add(char);
            if (uniqueChars.size >= minUniqueChars) {
                return true;
            }
        }
        return false;
    }
}