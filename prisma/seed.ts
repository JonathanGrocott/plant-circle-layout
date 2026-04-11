import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const org = await prisma.organization.upsert({
    where: { id: "plant-circle-demo-org" },
    update: {},
    create: {
      id: "plant-circle-demo-org",
      name: "Plant Circle Demo",
    },
  });

  await prisma.site.upsert({
    where: { id: "berlin-hq-site" },
    update: {},
    create: {
      id: "berlin-hq-site",
      organizationId: org.id,
      name: "Berlin HQ",
      address: "Kastanienallee 76, 10435 Berlin",
    },
  });

  const users = [
    { id: "admin-user", email: "admin@plantcircle.local", role: "ADMIN" as const, name: "Admin User" },
    {
      id: "designer-user",
      email: "designer@plantcircle.local",
      role: "DESIGNER" as const,
      name: "Design Lead",
    },
    { id: "care-user", email: "care@plantcircle.local", role: "CARE" as const, name: "Care Specialist" },
  ];

  for (const item of users) {
    await prisma.user.upsert({
      where: { id: item.id },
      update: {
        email: item.email,
        name: item.name,
      },
      create: {
        id: item.id,
        email: item.email,
        name: item.name,
      },
    });

    await prisma.membership.upsert({
      where: {
        userId_organizationId: {
          userId: item.id,
          organizationId: org.id,
        },
      },
      update: {
        role: item.role,
      },
      create: {
        userId: item.id,
        organizationId: org.id,
        role: item.role,
      },
    });
  }

  console.log("Seed complete:", {
    orgId: org.id,
    users: users.map((item) => item.email),
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
