import { PrismaClient } from "@prisma/client";

declare global {
  var prismaGlobal: PrismaClient;
}

if (process.env.NODE_ENV !== "production") {
  if (!global.prismaGlobal) {
    global.prismaGlobal = new PrismaClient();
  }
}

const prisma = global.prismaGlobal ?? new PrismaClient();

// Extend Prisma type to include variationFeedback if not already present
declare module "@prisma/client" {
  interface PrismaClient {
    variationFeedback: any;
  }
}

export default prisma;
