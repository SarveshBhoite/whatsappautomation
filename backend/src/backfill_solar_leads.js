const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function backfill() {
  const solarConvs = await prisma.conversation.findMany({
    where: {
      messages: {
        some: {
          content: { contains: 'Solar Business', mode: 'insensitive' }
        }
      }
    },
    include: {
      messages: {
        orderBy: { createdAt: 'asc' }
      }
    }
  });

  console.log('Found solar ad conversations:', solarConvs.length);

  for (const conv of solarConvs) {
    const existing = await prisma.aiCapturedLead.findFirst({
      where: { organizationId: conv.organizationId, customerPhone: conv.customerPhone }
    });

    const firstInbound = conv.messages.find(m => m.direction === 'inbound');
    const adMatch = firstInbound && firstInbound.content ? firstInbound.content.match(/\[Customer clicked Meta Ad:\s*"([^"]+)"\]/i) : null;
    const adTitle = adMatch ? adMatch[1] : 'Solar Business साठी मिळवा अधिक ग्राहक';
    const notes = '[Meta Ad: "' + adTitle + '"] Customer clicked Meta Ad on WhatsApp. First query: "' + (firstInbound ? firstInbound.content : 'Inquiry') + '"';

    if (!existing) {
      await prisma.aiCapturedLead.create({
        data: {
          organizationId: conv.organizationId,
          customerPhone: conv.customerPhone,
          customerName: conv.customerName || 'WhatsApp Lead',
          topicDiscussed: ('Meta Ad: ' + adTitle).slice(0, 255),
          category: 'Services / Projects',
          intention: 'BUY_SERVICE',
          notes: notes,
          remark: 'Meta Ad: ' + adTitle,
          status: 'NEW'
        }
      });
      console.log('Created lead for:', conv.customerPhone, conv.customerName);
    } else {
      console.log('Lead already exists for:', conv.customerPhone);
    }
  }
}

backfill().then(() => {
  console.log('Done!');
  process.exit(0);
}).catch(err => {
  console.error(err);
  process.exit(1);
});
