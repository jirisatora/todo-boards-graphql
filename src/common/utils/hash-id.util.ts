import Hashids from "hashids";

export class HashIdUtil {
    private static readonly hashids = new Hashids("TODO BOARDS", 8);

    public static encode(id: number): string {
        return this.hashids.encode(id);
    }

    public static decode(hash: string): number | null {
        try {
            const decoded = this.hashids.decode(hash);
            if (decoded.length === 0) {
                return null;
            }
            return typeof decoded[0] === "number" ? decoded[0] : null;
        } catch {
            return null;
        }
    }
}