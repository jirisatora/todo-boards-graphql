import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createClient } from "redis";

@Injectable()
export class RedisService implements OnModuleDestroy {
    private client: ReturnType<typeof createClient>;

    constructor(configService: ConfigService) {
        const redisUrl = configService.get<string>("REDIS_URL");

        if (!redisUrl) {
            throw new Error("Environment variable REDIS_URL is not set.");
        }

        this.client = createClient({ url: redisUrl });
        this.client.connect().catch(err => {
            throw err;
        });
    }

    public getClient(): ReturnType<typeof createClient> {
        return this.client;
    }

    async onModuleDestroy(): Promise<void> {
        await this.client.quit();
    }
}