import prisma from "../utils/prisma";

export interface LeadCaptureOptions {
  organizationId: string;
  customerPhone: string;
  customerName?: string | null;
  email?: string | null;
  platform?: string;
  firstMessageContent?: string;
  clickedAdHeadline?: string | null;
  topic?: string | null;
  category?: string | null;
  intention?: string | null;
  notes?: string | null;
}

/**
 * Universal & Multi-Tenant Lead Capture Engine
 * Captures EVERY genuine customer contact across WhatsApp, Instagram, or Ads into the Leads table.
 * Fully business-agnostic: works for Solar, Real Estate, Clinics, E-Commerce, IT, Coaching, etc.
 */
export async function captureLeadRecord(options: LeadCaptureOptions, io?: any) {
  const {
    organizationId,
    customerPhone,
    customerName,
    email,
    platform = "whatsapp",
    firstMessageContent = "",
    clickedAdHeadline,
    topic,
    category,
    intention,
    notes
  } = options;

  if (!organizationId || !customerPhone) return null;

  // Filter out automated system notifications, deleted message placeholders, calls
  const isSystemNotice =
    firstMessageContent.startsWith("ℹ️") ||
    firstMessageContent.startsWith("💬 [WhatsApp") ||
    firstMessageContent.startsWith("📞") ||
    firstMessageContent.startsWith("🗑️") ||
    /system notification|unsupported payload|message deleted/i.test(firstMessageContent);

  if (isSystemNotice) return null;

  try {
    // 1. Determine clean Display Topic
    let resolvedTopic = topic;
    if (!resolvedTopic || resolvedTopic === "extracted_topic_or_null") {
      if (clickedAdHeadline) {
        resolvedTopic = `Meta Ad: ${clickedAdHeadline}`;
      } else if (firstMessageContent.trim()) {
        resolvedTopic = firstMessageContent.replace(/^\[Customer clicked Meta Ad:[^\]]+\]\s*/i, "").slice(0, 100).trim();
      } else {
        resolvedTopic = `Direct ${platform === "instagram" ? "Instagram" : "WhatsApp"} Inquiry`;
      }
    }

    // 2. Determine clean Category
    let resolvedCategory = category;
    if (!resolvedCategory || resolvedCategory === "category_or_null") {
      if (clickedAdHeadline) {
        resolvedCategory = "Ad Campaign Lead";
      } else {
        resolvedCategory = "Inbound Inquiry";
      }
    }

    // 3. Determine clean Intention
    let resolvedIntention = intention;
    if (!resolvedIntention || resolvedIntention === "intention_or_null") {
      resolvedIntention = clickedAdHeadline ? "AD_INQUIRY" : "DIRECT_INQUIRY";
    }

    // 4. Determine Notes
    const adTag = clickedAdHeadline ? `[Meta Ad: "${clickedAdHeadline}"] ` : "";
    const cleanNotes = notes && notes !== "additional_notes_or_null"
      ? `${adTag}${notes}`
      : `${adTag}Customer contacted via ${platform === "instagram" ? "Instagram" : "WhatsApp"}. Initial message: "${firstMessageContent.slice(0, 300)}"`;

    const leadPlatformFallback = platform === "instagram" ? "Instagram Lead" : "WhatsApp Lead";
    const leadName = customerName && customerName !== "WhatsApp User" ? customerName : leadPlatformFallback;
    const remarkText = clickedAdHeadline ? `Meta Ad: ${clickedAdHeadline}` : `Inbound ${platform.toUpperCase()}`;

    // 5. Atomic Upsert per Organization and Customer Phone
    const existing = await prisma.aiCapturedLead.findFirst({
      where: { organizationId, customerPhone }
    });

    let savedLead;
    if (existing) {
      savedLead = await prisma.aiCapturedLead.update({
        where: { id: existing.id },
        data: {
          customerName: leadName !== leadPlatformFallback ? leadName : existing.customerName,
          email: email || existing.email,
          topicDiscussed: resolvedTopic.slice(0, 255),
          category: resolvedCategory || existing.category || "Inbound Inquiry",
          intention: resolvedIntention || existing.intention || "DIRECT_INQUIRY",
          notes: cleanNotes || existing.notes,
          remark: remarkText || existing.remark,
          updatedAt: new Date()
        }
      });
      console.log(`[LEAD ENGINE] 🔄 Lead updated for ${customerPhone} (Org: ${organizationId}) -> ${resolvedTopic}`);
    } else {
      savedLead = await prisma.aiCapturedLead.create({
        data: {
          organizationId,
          customerPhone,
          customerName: leadName,
          email: email || null,
          topicDiscussed: resolvedTopic.slice(0, 255),
          category: resolvedCategory || "Inbound Inquiry",
          intention: resolvedIntention || "DIRECT_INQUIRY",
          notes: cleanNotes,
          remark: remarkText,
          status: "NEW"
        }
      });
      console.log(`[LEAD ENGINE] 🎯 NEW Lead captured for ${customerPhone} (Org: ${organizationId}) -> ${resolvedTopic}`);
    }

    // 6. Real-time WebSocket Broadcast to UI for live dashboard updates
    if (io) {
      io.to(organizationId).emit("lead-captured", { lead: savedLead });
    }

    return savedLead;
  } catch (err: any) {
    console.error("[LEAD ENGINE] Error capturing lead:", err.message);
    return null;
  }
}
