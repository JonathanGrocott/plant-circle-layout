import { PrismaAdapter } from "@auth/prisma-adapter";
import { AppRole } from "@prisma/client";
import type { NextAuthOptions } from "next-auth";
import { getServerSession } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import EmailProvider from "next-auth/providers/email";
import GoogleProvider from "next-auth/providers/google";
import { redirect } from "next/navigation";
import { env, hasEmailMagicLink, hasGoogleAuth } from "@/lib/env";
import { prisma } from "@/lib/prisma";

async function ensureMembership(userId: string) {
  const existingMembership = await prisma.membership.findFirst({
    where: { userId },
    orderBy: { createdAt: "asc" },
  });

  if (existingMembership) {
    return existingMembership;
  }

  const existingOrganization = await prisma.organization.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });

  if (existingOrganization) {
    return prisma.membership.create({
      data: {
        userId,
        organizationId: existingOrganization.id,
        role: "CARE",
      },
    });
  }

  const organization = await prisma.organization.create({
    data: { name: "Plant Circle" },
  });

  await prisma.site.create({
    data: {
      organizationId: organization.id,
      name: "Default Site",
    },
  });

  return prisma.membership.create({
    data: {
      userId,
      organizationId: organization.id,
      role: "ADMIN",
    },
  });
}

const providers: NextAuthOptions["providers"] = [];

if (hasGoogleAuth) {
  providers.push(
    GoogleProvider({
      clientId: env.GOOGLE_CLIENT_ID!,
      clientSecret: env.GOOGLE_CLIENT_SECRET!,
      allowDangerousEmailAccountLinking: true,
    }),
  );
}

if (hasEmailMagicLink) {
  providers.push(
    EmailProvider({
      server: {
        host: env.EMAIL_SERVER_HOST,
        port: Number(env.EMAIL_SERVER_PORT),
        auth: {
          user: env.EMAIL_SERVER_USER,
          pass: env.EMAIL_SERVER_PASSWORD,
        },
      },
      from: env.EMAIL_FROM,
    }),
  );
}

if (process.env.NODE_ENV !== "production") {
  providers.push(
    CredentialsProvider({
      name: "Dev Login",
      credentials: {
        email: { label: "Email", type: "email" },
      },
      async authorize(credentials) {
        const email = credentials?.email?.trim().toLowerCase();
        if (!email) {
          return null;
        }

        let user = await prisma.user.findUnique({ where: { email } });
        if (!user) {
          user = await prisma.user.create({
            data: {
              email,
              name: email.split("@")[0],
            },
          });

          const org = await prisma.organization.create({ data: { name: "Plant Circle Demo" } });
          await prisma.site.create({
            data: {
              organizationId: org.id,
              name: "Berlin HQ",
              address: "Kastanienallee 76, Berlin",
            },
          });
          await prisma.membership.create({
            data: {
              userId: user.id,
              organizationId: org.id,
              role: "ADMIN",
            },
          });
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
        };
      },
    }),
  );
}

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma),
  session: {
    strategy: "jwt",
  },
  secret: env.NEXTAUTH_SECRET,
  providers,
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider !== "google") {
        return true;
      }

      const googleProfile = profile as { email_verified?: boolean } | undefined;
      return googleProfile?.email_verified === true;
    },
    async jwt({ token, user }) {
      if (user?.id) {
        token.userId = user.id;
      }

      if (token.userId) {
        const membership = await ensureMembership(token.userId);
        token.orgId = membership?.organizationId;
        token.role = (membership?.role ?? "CARE") as AppRole;
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user && token.userId && token.orgId && token.role) {
        session.user.id = token.userId;
        session.user.orgId = token.orgId;
        session.user.role = token.role;
      }
      return session;
    },
  },
  pages: {
    signIn: "/auth/signin",
  },
};

export async function auth() {
  return getServerSession(authOptions);
}

export async function requireAuth() {
  const session = await auth();
  if (!session?.user?.id || !session.user.orgId || !session.user.role) {
    redirect("/auth/signin");
  }

  return session;
}
