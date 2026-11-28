import { Router, Request, Response } from "express";
import axios from "axios";
import prisma from "../utils/prisma";
import { validateAccountOwnership } from "../utils/accountResolver";
import { WhatsAppService } from "../services/whatsappService";
import { InstagramService } from "../services/instagramService";
import { generateFlow } from "../services/aiFlowGenerator";
import { io } from "../index";

const router = Router();
// Helper to resolve org ID from request headers
const getOrgId = (req: Request): string => {
  const headerVal = req.headers["x-organization-id"];
  if (Array.isArray(headerVal) && headerVal[0]) return headerVal[0];
  if (typeof headerVal === "string" && headerVal.trim() !== "") return headerVal.trim();
  return (req.query.orgId as string) || (req.query.organizationId as string) || (req.body?.orgId as string) || (req.body?.organizationId as string) || "";
};

// POST: Authenticate user credentials against PostgreSQL database
router.post("/login", async (req: Request, res: Response) => {
  try {
    const { email, password, loginType } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }

    // 1. Find user in database by email
    const user = await prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      include: { organization: true }
    });

    if (!user) {
      return res.status(401).json({ error: "Invalid email address or password" });
    }

    // 2. Validate password
    if (user.password && user.password !== password) {
      return res.status(401).json({ error: "Invalid email address or password" });
    }

    // 3. Super Admin Login Validation
    if (loginType === "super_admin") {
      if (user.role !== "super_admin") {
        return res.status(403).json({ error: "Access denied. User account is not a Super Admin." });
      }

      return res.status(200).json({
        success: true,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          organizationId: user.organizationId,
          enabledModules: (user.organization as any)?.enabledModules || []
        }
      });
    }

    // 4. Client Portal Login (Organization automatically linked from DB)
    if (user.organization) {
      const orgStatus = (user.organization as any).status;
      if (orgStatus === "PENDING_APPROVAL") {
        return res.status(403).json({
          error: "Your registration is currently pending admin approval. Once approved, you will be able to log in to your workspace.",
          status: "PENDING_APPROVAL"
        });
      }
      if (orgStatus === "SUSPENDED" || orgStatus === "REJECTED") {
        return res.status(403).json({ error: "Organization account has been suspended or rejected. Please contact support." });
      }
    }

    return res.status(200).json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        organizationId: user.organizationId,
        organizationName: user.organization?.name || "Client Workspace",
        enabledModules: (user.organization as any)?.enabledModules || []
      }
    });
  } catch (error: any) {
    console.error("Error during authentication:", error);
    return res.status(500).json({ error: "Authentication failed", details: error.message });
  }
});

// GET: Fetch All-in-One Omnichannel Command Dashboard Overview
router.get("/dashboard/overview", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);

    // 1. Fetch organization with configurations
    const org = await (prisma.organization as any).findUnique({
      where: { id: organizationId },
      include: {
        waConfigs: true,
        igConfigs: true,
        ytConfigs: true,
        gmbConfigs: true,
        linkedInConfig: true,
        gmailConfigs: true,
        aiAgentConfigs: true,
      }
    });

    if (!org) {
      return res.status(404).json({ error: "Organization not found" });
    }

    const defaultWa = org.waConfigs?.find((c: any) => c.isDefault) || org.waConfigs?.[0];
    const defaultIg = org.igConfigs?.find((c: any) => c.isDefault) || org.igConfigs?.[0];
    const defaultGmail = org.gmailConfigs?.find((c: any) => c.isDefault) || org.gmailConfigs?.[0];
    const defaultYt = org.ytConfigs?.find((c: any) => c.isDefault) || org.ytConfigs?.[0];
    const defaultGmb = org.gmbConfigs?.find((c: any) => c.isDefault) || org.gmbConfigs?.[0];

    // 2. Compute Connected Platforms Health Status
    const isGoogleConnected = Boolean(defaultGmb?.googleRefreshToken || defaultGmb?.accessToken || defaultGmb?.refreshToken);
    const hasGoogleAds = Boolean(defaultGmb?.googleAdsCustomerId || defaultGmb?.accountId || isGoogleConnected);
    const hasGmb = Boolean(defaultGmb?.googleLocationId || defaultGmb?.locationId || isGoogleConnected || defaultGmb?.locationName);

    const platforms = {
      whatsapp: {
        connected: Boolean(defaultWa?.phoneNumberId && defaultWa?.accessToken),
        name: "WhatsApp Cloud API",
        status: defaultWa?.phoneNumberId ? "Operational" : "Not Configured"
      },
      instagram: {
        connected: Boolean(defaultIg?.pageAccessToken && defaultIg?.instagramAccountId),
        name: "Instagram Messaging",
        status: defaultIg?.instagramAccountId ? "Operational" : "Not Configured"
      },
      google_ads: {
        connected: hasGoogleAds,
        name: "Google Ads",
        status: hasGoogleAds ? "Operational" : "Not Configured",
        accountEmail: defaultGmb?.googleEmail || null,
        accountName: defaultGmb?.googleName || null,
        accountPicture: defaultGmb?.googlePicture || null,
        customerId: defaultGmb?.googleAdsCustomerId || defaultGmb?.accountId || null
      },
      meta_ads: {
        connected: Boolean(defaultIg?.pageAccessToken),
        name: "Meta Ads Manager",
        status: defaultIg?.pageAccessToken ? "Operational" : "Not Configured"
      },
      linkedin: {
        connected: Boolean(org.linkedInConfig?.accessToken),
        name: "LinkedIn Publishing",
        status: org.linkedInConfig?.accessToken ? "Operational" : "Not Configured"
      },
      youtube: {
        connected: Boolean(defaultYt?.accessToken || defaultYt?.channelId),
        name: "YouTube Channel",
        status: (defaultYt?.accessToken || defaultYt?.channelId) ? "Operational" : "Not Configured",
        channelName: defaultYt?.channelName || null,
        channelHandle: defaultYt?.channelHandle || null
      },
      gmb: {
        connected: hasGmb,
        name: "Google Business Profile",
        status: hasGmb ? "Operational" : "Not Configured",
        locationName: defaultGmb?.locationName || null,
        accountEmail: defaultGmb?.googleEmail || null,
        accountName: defaultGmb?.googleName || null,
        accountPicture: defaultGmb?.googlePicture || null
      },
      gmail: {
        connected: Boolean(defaultGmail?.emailAddress && (defaultGmail?.accessToken || defaultGmail?.refreshToken)),
        name: "Gmail Auto-Pilot",
        status: defaultGmail?.emailAddress ? "Operational" : "Not Configured"
      },
      ai_agent: {
        connected: Boolean(org.aiAgentConfigs?.[0]?.isActive !== false),
        name: "AI Autonomous Agent",
        status: "Operational"
      }
    };

    // 3. Quantitative KPI Aggregations (Org Isolated)
    const [
      totalConversations,
      whatsappConvs,
      instagramConvs,
      aiInquiriesHandled,
      aiRepliesCount,
      capturedLeadsCount,
      totalReviewCount,
      reviewsAutoReplied,
      linkedInPostsCount,
      activeGoogleCampaigns,
      activeMetaCampaigns,
      gmailThreadsCount,
      knowledgeItemsCount
    ] = await Promise.all([
      prisma.conversation.count({ where: { organizationId } }),
      prisma.conversation.count({ where: { organizationId, platform: "whatsapp" } }),
      prisma.conversation.count({ where: { organizationId, platform: "instagram" } }),
      // Conversations handled autonomously by AI (bot not paused)
      prisma.conversation.count({ where: { organizationId, isBotPaused: false } }),
      // Total outbound AI replies dispatched across conversations
      prisma.message.count({
        where: {
          conversation: { organizationId },
          direction: "outbound"
        }
      }),
      prisma.aiCapturedLead.count({ where: { organizationId } }),
      prisma.googleReview.count({ where: { organizationId } }),
      // Reviews with automated AI reply status or attached reviewReply
      prisma.googleReview.count({
        where: {
          organizationId,
          OR: [
            { replyStatus: "REPLIED" },
            { replyStatus: "AI_REPLIED" },
            { replyText: { not: null } },
            { reviewReply: { isNot: null } }
          ]
        }
      }),
      prisma.linkedInPost.count({ where: { organizationId } }),
      prisma.googleAdCampaign.count({ where: { organizationId, status: "ENABLED" } }).catch(() => 0),
      prisma.metaAdCampaign.count({ where: { organizationId, status: "ACTIVE" } }).catch(() => 0),
      prisma.gmailThread.count({ where: { organizationId } }).catch(() => 0),
      prisma.aiKnowledgeItem.count({ where: { organizationId } }).catch(() => 0)
    ]);

    // 4. Calculate Dynamic Real Efficiency Metrics
    const totalOutbound = aiRepliesCount;
    const automationRate = totalConversations > 0
      ? Math.round((aiInquiriesHandled / totalConversations) * 100)
      : 100;

    // Platform Distribution Breakdown (Real Counts)
    const channelDistribution = [
      { name: "WhatsApp", count: whatsappConvs, color: "#10B981" },
      { name: "Instagram", count: instagramConvs, color: "#EC4899" },
      { name: "Google Reviews", count: totalReviewCount, color: "#F59E0B" },
      { name: "AI Leads", count: capturedLeadsCount, color: "#8B5CF6" },
      { name: "Social & Ads", count: activeGoogleCampaigns + activeMetaCampaigns + linkedInPostsCount, color: "#0284C7" },
      { name: "Gmail Threads", count: gmailThreadsCount, color: "#F43F5E" }
    ];

    // 5. 7-Day Activity Trend (Daily Aggregation)
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
    sevenDaysAgo.setHours(0, 0, 0, 0);

    const [recentMessages, recentLeads, recentReviews] = await Promise.all([
      prisma.message.findMany({
        where: {
          conversation: { organizationId },
          createdAt: { gte: sevenDaysAgo }
        },
        select: { createdAt: true, direction: true }
      }),
      prisma.aiCapturedLead.findMany({
        where: {
          organizationId,
          createdAt: { gte: sevenDaysAgo }
        },
        select: { createdAt: true }
      }),
      prisma.googleReview.findMany({
        where: {
          organizationId,
          createdAt: { gte: sevenDaysAgo }
        },
        select: { createdAt: true }
      })
    ]);

    // Days bucketing (7 days)
    const dayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const trendDays: Array<{ day: string; date: string; inquiries: number; leads: number; reviews: number; total: number }> = [];
    
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split("T")[0];
      const dayName = dayLabels[d.getDay()];

      const dayInquiries = recentMessages.filter(m => m.createdAt.toISOString().split("T")[0] === dateStr).length;
      const dayLeads = recentLeads.filter(l => l.createdAt.toISOString().split("T")[0] === dateStr).length;
      const dayReviews = recentReviews.filter(r => r.createdAt.toISOString().split("T")[0] === dateStr).length;

      trendDays.push({
        day: i === 0 ? "Today" : dayName,
        date: dateStr,
        inquiries: dayInquiries,
        leads: dayLeads,
        reviews: dayReviews,
        total: dayInquiries + dayLeads + dayReviews
      });
    }

    // 5. Latest 4 Cross-Platform Notifications / Activity Events
    const rawEvents: Array<{
      id: string;
      platform: "whatsapp" | "instagram" | "reviews" | "linkedin" | "gmail" | "ai_agent" | "ads";
      platformName: string;
      title: string;
      description: string;
      badge: string;
      timestamp: Date;
      link: string;
    }> = [];

    // Latest conversations messages
    const latestConvs = await prisma.conversation.findMany({
      where: { organizationId },
      include: {
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1
        }
      },
      orderBy: { updatedAt: "desc" },
      take: 4
    });

    for (const conv of latestConvs) {
      if (conv.messages.length > 0) {
        const lastMsg = conv.messages[0];
        const isIg = conv.platform === "instagram";
        let snippet = lastMsg.content || "Inbound message";
        if (snippet.includes("lookaside.fbsbx.com")) snippet = "📷 Photo Attachment";
        if (snippet.includes(".mp4") || snippet.includes("video")) snippet = "🎥 Video / Reel";

        rawEvents.push({
          id: `conv_${conv.id}`,
          platform: isIg ? "instagram" : "whatsapp",
          platformName: isIg ? "Instagram DM" : "WhatsApp Chat",
          title: `New message from ${conv.customerName || conv.customerPhone}`,
          description: snippet.slice(0, 80),
          badge: lastMsg.direction === "inbound" ? "Inbound" : "Auto-Replied",
          timestamp: lastMsg.createdAt,
          link: isIg ? "/instagram" : "/whatsapp"
        });
      }
    }

    // Latest Google Reviews
    const latestReviews = await prisma.googleReview.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      take: 2
    });

    for (const r of latestReviews) {
      rawEvents.push({
        id: `rev_${r.id}`,
        platform: "reviews",
        platformName: "Google Business",
        title: `New ${r.starRating}★ Review from ${r.reviewerName || "Customer"}`,
        description: r.comment ? r.comment.slice(0, 80) : "Customer left a 5-star rating on Google Maps.",
        badge: "Review Sync",
        timestamp: r.createdAt,
        link: "/reviews"
      });
    }

    // Latest AI Captured Leads
    const latestLeads = await prisma.aiCapturedLead.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      take: 2
    });

    for (const l of latestLeads) {
      rawEvents.push({
        id: `lead_${l.id}`,
        platform: "ai_agent",
        platformName: "AI Lead Capture",
        title: `New Lead Captured: ${l.customerName || l.customerPhone}`,
        description: `Phone: ${l.customerPhone} • Inquiry: ${l.topicDiscussed || "Customer Consultation"}`,
        badge: "Lead Qualified",
        timestamp: l.createdAt,
        link: "/ai-agent"
      });
    }

    // Latest LinkedIn Posts
    const latestPosts = await prisma.linkedInPost.findMany({
      where: { organizationId },
      orderBy: { publishedAt: "desc" },
      take: 1
    });

    for (const p of latestPosts) {
      rawEvents.push({
        id: `post_${p.id}`,
        platform: "linkedin",
        platformName: "LinkedIn Studio",
        title: `Published Post: "${(p.summary || "LinkedIn Update").slice(0, 45)}..."`,
        description: `Engagement: ${p.likesCount || 0} Likes, ${p.commentsCount || 0} Comments`,
        badge: "Published",
        timestamp: p.publishedAt || p.createdAt,
        link: "/linkedin"
      });
    }

    // Sort all events by newest first and pick top 4
    rawEvents.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    const latestNotifications = rawEvents.slice(0, 4);

    return res.status(200).json({
      success: true,
      organization: {
        id: org.id,
        name: org.name,
        status: org.status,
        enabledModules: org.enabledModules,
      },
      platforms,
      kpis: {
        totalConversations,
        whatsappConvs,
        instagramConvs,
        aiInquiriesHandled,
        aiRepliesCount,
        capturedLeadsCount,
        totalReviewCount,
        reviewsAutoReplied,
        linkedInPostsCount,
        activeAdCampaigns: activeGoogleCampaigns + activeMetaCampaigns,
        gmailThreadsCount,
        knowledgeItemsCount
      },
      efficiency: {
        automationRate,
        aiRepliesCount,
        inquiriesHandled: aiInquiriesHandled,
        activeChannels: Object.values(platforms).filter(p => p.connected).length
      },
      channelDistribution,
      trendDays,
      latestNotifications
    });
  } catch (error: any) {
    console.error("[DashboardOverview] Error generating dashboard overview:", error);
    return res.status(500).json({ error: "Failed to generate dashboard overview", details: error.message });
  }
});

// GET: Fetch organization's WhatsApp Configuration
router.get("/config", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const config = await prisma.whatsAppConfig.findFirst({
      where: { organizationId, isActive: true },
      orderBy: { isDefault: "desc" },
    });
    return res.status(200).json(config || {
      phoneNumberId: "",
      wabaId: "",
      accessToken: "",
      webhookVerifyToken: `verify_${organizationId.slice(0, 8)}`,
    });
  } catch (error: any) {
    console.error("Error fetching WhatsApp config:", error);
    return res.status(500).json({ error: "Failed to fetch WhatsApp config", details: error.message });
  }
});

// POST: Save/Update organization's WhatsApp Configuration
router.post("/config", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { phoneNumberId, wabaId, accessToken, phoneNumber, accountName } = req.body;

    const existing = await prisma.whatsAppConfig.findFirst({
      where: { organizationId, phoneNumberId: phoneNumberId || undefined },
    });

    let config;
    if (existing) {
      config = await prisma.whatsAppConfig.update({
        where: { id: existing.id },
        data: {
          ...(phoneNumberId !== undefined && { phoneNumberId }),
          ...(wabaId !== undefined && { wabaId }),
          ...(accessToken !== undefined && { accessToken }),
          ...(phoneNumber && { phoneNumber }),
          ...(accountName && { accountName }),
        },
      });
    } else {
      const existingCount = await prisma.whatsAppConfig.count({ where: { organizationId } });
      config = await prisma.whatsAppConfig.create({
        data: {
          organizationId,
          phoneNumberId: phoneNumberId || "",
          wabaId: wabaId || "",
          accessToken: accessToken || "",
          phoneNumber: phoneNumber || "",
          isDefault: existingCount === 0,
        },
      });
    }
    return res.status(200).json(config);
  } catch (error: any) {
    console.error("Error saving WhatsApp config:", error);
    return res.status(500).json({ error: "Failed to save WhatsApp config", details: error.message });
  }
});

// GET: List all conversations for the organization (account-scoped)
router.get("/conversations", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { phoneNumberId, instagramAccountId, platform, accountId, page, limit } = req.query;

    const pageNum = page ? Math.max(1, parseInt(page as string, 10)) : 1;
    const pageSize = limit ? Math.max(1, parseInt(limit as string, 10)) : (page ? 50 : undefined);
    const skip = pageSize ? (pageNum - 1) * pageSize : undefined;

    const whereClause: any = { organizationId };

    if (platform) {
      whereClause.platform = platform as string;
    }

    if (platform === "whatsapp") {
      let targetPhoneId = phoneNumberId as string;
      if (accountId) {
        const isValid = await validateAccountOwnership(organizationId, "whatsapp", accountId as string);
        if (!isValid) {
          return res.status(403).json({ error: "ACCOUNT_NOT_AUTHORIZED", details: "Account does not belong to organization" });
        }
        const waConfig = await prisma.whatsAppConfig.findUnique({ where: { id: accountId as string } });
        if (waConfig && waConfig.phoneNumberId) {
          targetPhoneId = waConfig.phoneNumberId;
        }
      }
      if (targetPhoneId) {
        // Match specific phoneNumberId OR include legacy NULL records if target is the primary default number
        const defaultConfig = await prisma.whatsAppConfig.findFirst({
          where: { organizationId, isDefault: true }
        });
        if (defaultConfig && defaultConfig.phoneNumberId === targetPhoneId) {
          whereClause.OR = [
            { phoneNumberId: targetPhoneId },
            { phoneNumberId: null }
          ];
        } else {
          whereClause.phoneNumberId = targetPhoneId;
        }
      } else {
        const activeConfig = await prisma.whatsAppConfig.findFirst({
          where: { organizationId, isActive: true },
          orderBy: { isDefault: "desc" },
        });
        if (activeConfig && activeConfig.phoneNumberId) {
          whereClause.OR = [
            { phoneNumberId: activeConfig.phoneNumberId },
            { phoneNumberId: null }
          ];
        }
      }
    } else if (platform === "instagram") {
      // Find all active Instagram accounts belonging to this organization
      const igAccounts = await prisma.instagramConfig.findMany({
        where: { organizationId, isActive: true }
      });

      // If no Instagram account is connected to this organization, strictly return empty list
      if (igAccounts.length === 0) {
        if (page || limit) {
          return res.status(200).json({
            conversations: [],
            total: 0,
            page: pageNum,
            limit: pageSize || 50,
            totalPages: 1,
          });
        }
        return res.status(200).json([]);
      }

      let targetIgId = instagramAccountId as string;
      let targetUsername: string | null = null;

      if (accountId) {
        const isValid = await validateAccountOwnership(organizationId, "instagram", accountId as string);
        if (!isValid) {
          return res.status(403).json({ error: "ACCOUNT_NOT_AUTHORIZED", details: "Account does not belong to organization" });
        }
        const igConfig = igAccounts.find((a) => a.id === accountId);
        if (igConfig) {
          targetIgId = igConfig.instagramAccountId;
          targetUsername = igConfig.username || null;
        }
      }

      // If no specific account was provided, select default or first connected account for this org
      if (!targetIgId && !accountId) {
        const activeConfig = igAccounts.find((a) => a.isDefault) || igAccounts[0];
        if (activeConfig) {
          targetIgId = activeConfig.instagramAccountId;
          targetUsername = activeConfig.username || null;
        }
      }

      const validHandles = [targetIgId, targetUsername].filter(Boolean) as string[];
      if (validHandles.length > 0) {
        whereClause.accountHandle = { in: validHandles };
      } else {
        // If no matching handle found for the selected account, isolate strictly
        whereClause.accountHandle = "__NO_MATCHING_ACCOUNT__";
      }
    }

    // Run count and conversations find in parallel
    const [totalCount, conversations] = await Promise.all([
      prisma.conversation.count({ where: whereClause }),
      prisma.conversation.findMany({
        where: whereClause,
        select: {
          id: true,
          customerPhone: true,
          customerName: true,
          platform: true,
          phoneNumberId: true,
          accountHandle: true,
          isBotPaused: true,
          updatedAt: true,
          messages: {
            orderBy: { createdAt: "desc" },
            take: 1, // Only last message for sidebar preview
            select: {
              id: true,
              content: true,
              createdAt: true,
              direction: true,
              status: true,
              messageType: true,
            },
          },
        },
        orderBy: { updatedAt: "desc" },
        ...(skip !== undefined ? { skip } : {}),
        ...(pageSize !== undefined ? { take: pageSize } : {}),
      }),
    ]);

    if (conversations.length === 0) {
      if (page || limit) {
        return res.status(200).json({
          conversations: [],
          total: totalCount,
          page: pageNum,
          limit: pageSize || 50,
          totalPages: pageSize ? Math.ceil(totalCount / pageSize) : 1,
        });
      }
      return res.status(200).json([]);
    }

    // High performance single batch query for unread counts
    const convIds = conversations.map((c) => c.id);
    const unreadCounts = await prisma.message.groupBy({
      by: ["conversationId"],
      where: {
        conversationId: { in: convIds },
        direction: "inbound",
        status: "unread",
      },
      _count: {
        _all: true,
      },
    });

    const unreadMap = new Map<string, number>();
    for (const item of unreadCounts) {
      unreadMap.set(item.conversationId, item._count._all);
    }

    const conversationsWithUnread = conversations.map((conv) => ({
      ...conv,
      unreadCount: unreadMap.get(conv.id) || 0,
    }));

    if (page || limit) {
      return res.status(200).json({
        conversations: conversationsWithUnread,
        total: totalCount,
        page: pageNum,
        limit: pageSize || 50,
        totalPages: pageSize ? Math.ceil(totalCount / pageSize) : 1,
      });
    }

    return res.status(200).json(conversationsWithUnread);
  } catch (error: any) {
    console.error("Error fetching conversations:", error);
    return res.status(500).json({ error: "Failed to fetch conversations", details: error.message });
  }
});

// GET: Fetch message history for a specific conversation (org-isolated)
router.get("/conversations/:id/messages", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { id } = req.params;

    // Find conversation by id first
    const conversation = await prisma.conversation.findUnique({
      where: { id: id as string }
    });

    if (!conversation) {
      return res.status(404).json({ error: "Conversation not found" });
    }

    // Verify organization ownership if organizationId header is present
    if (organizationId && conversation.organizationId && conversation.organizationId !== organizationId) {
      return res.status(404).json({ error: "Conversation unauthorized for this organization" });
    }

    const messages = await prisma.message.findMany({
      where: { conversationId: id as string },
      include: {
        quotedMessage: true,
      },
      orderBy: { createdAt: "asc" },
    });

    return res.status(200).json(messages);
  } catch (error: any) {
    console.error("Error fetching message history:", error);
    return res.status(500).json({ error: "Failed to fetch message history", details: error.message });
  }
});

// DELETE: Delete a conversation and its messages (org-isolated)
router.delete("/conversations/:id", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { id } = req.params;

    const conversation = await prisma.conversation.findFirst({
      where: { id: id as string, organizationId }
    });

    if (!conversation) {
      return res.status(404).json({ error: "Conversation not found or unauthorized" });
    }

    // Delete messages first, then conversation
    await prisma.message.deleteMany({ where: { conversationId: id as string } });
    await prisma.conversation.delete({ where: { id: id as string } });

    return res.status(200).json({ success: true, message: "Conversation deleted successfully" });
  } catch (error: any) {
    console.error("Error deleting conversation:", error);
    return res.status(500).json({ error: "Failed to delete conversation", details: error.message });
  }
});

// GET: Fetch active flow or list of flows
router.get("/flows", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { platform, category, status, search } = req.query;

    const whereClause: any = { organizationId };

    if (platform) {
      whereClause.platform = platform as string;
    }
    if (category && category !== "All") {
      whereClause.category = category as string;
    }
    if (status && status !== "All") {
      whereClause.status = status as string;
    }
    if (search) {
      whereClause.OR = [
        { name: { contains: search as string, mode: "insensitive" } },
        { description: { contains: search as string, mode: "insensitive" } },
        { category: { contains: search as string, mode: "insensitive" } },
      ];
    }

    const flows = await prisma.flow.findMany({
      where: whereClause,
      orderBy: [{ isActive: "desc" }, { updatedAt: "desc" }],
    });

    return res.status(200).json(flows);
  } catch (error: any) {
    console.error("Error fetching flows:", error);
    return res.status(500).json({ error: "Failed to fetch flows", details: error.message });
  }
});

// GET: Fetch single flow by ID
router.get("/flows/:id", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { id } = req.params;

    const flow = await prisma.flow.findFirst({
      where: { id: id as string, organizationId },
    });

    if (!flow) {
      return res.status(404).json({ error: "Flow not found" });
    }

    return res.status(200).json(flow);
  } catch (error: any) {
    console.error("Error fetching flow:", error);
    return res.status(500).json({ error: "Failed to fetch flow", details: error.message });
  }
});

// POST: Save or Update a Flow
router.post("/flows", async (req: Request, res: Response) => {
  console.log("------------------------------------------");
  console.log("[SAVE FLOW API] Incoming Request Payload:");
  console.log(JSON.stringify(req.body, null, 2));

  try {
    const organizationId = getOrgId(req);
    const { id, name, description, category, status, isDefault, graphJson, isActive, platform } = req.body;

    if (!name || !graphJson) {
      const valError = "Missing required fields: name, graphJson";
      console.error("[SAVE FLOW API] Validation Error:", valError);
      return res.status(400).json({ success: false, error: valError });
    }

    const flowPlatform = platform || "whatsapp";
    const flowCategory = category || "Custom";
    let flowStatus = status || (isActive ? "Active" : "Draft");

    if (isActive) {
      flowStatus = "Active";
      // Deactivate all other flows OF THE SAME PLATFORM
      await prisma.flow.updateMany({
        where: { organizationId, platform: flowPlatform, isActive: true },
        data: { isActive: false, status: "Published" },
      });
    }

    if (isDefault) {
      await prisma.flow.updateMany({
        where: { organizationId, platform: flowPlatform, isDefault: true },
        data: { isDefault: false },
      });
    }

    let flow;

    if (id) {
      // Check if updating to an existing flow ID that exists
      const existingFlow = await prisma.flow.findFirst({ where: { id, organizationId } });
      if (existingFlow) {
        flow = await prisma.flow.update({
          where: { id },
          data: {
            name,
            description: description || "",
            category: flowCategory,
            status: flowStatus,
            isDefault: !!isDefault,
            graphJson,
            platform: flowPlatform,
            isActive: !!isActive,
          },
        });
      } else {
        // If ID does not exist in DB (e.g. temporary ID), create new record
        flow = await prisma.flow.create({
          data: {
            name,
            description: description || "",
            category: flowCategory,
            status: flowStatus,
            isDefault: !!isDefault,
            graphJson,
            platform: flowPlatform,
            isActive: !!isActive,
            organizationId,
          },
        });
      }
    } else {
      // Create new
      flow = await prisma.flow.create({
        data: {
          name,
          description: description || "",
          category: flowCategory,
          status: flowStatus,
          isDefault: !!isDefault,
          graphJson,
          platform: flowPlatform,
          isActive: !!isActive,
          organizationId,
        },
      });
    }

    const io = req.app.get("io");
    if (io) {
      io.to(organizationId).emit(id ? "flow-updated" : "flow-created", flow);
      if (isActive) {
        io.to(organizationId).emit("flow-activated", flow);
      }
    }

    console.log("[SAVE FLOW API] Response Payload:");
    console.log(JSON.stringify(flow, null, 2));

    return res.status(200).json({ success: true, message: "Flow saved successfully", data: flow });
  } catch (error: any) {
    console.error("==========================================");
    console.error("[SAVE FLOW API] EXCEPTION ENCOUNTERED:");
    console.error("Error Message:", error?.message || error);
    console.error("Error Code:", error?.code);
    console.error("Stack Trace:\n", error?.stack);
    console.error("==========================================");

    let clientMessage = error?.message || "Failed to save flow";
    if (error?.code === "P2002") {
      clientMessage = "Flow name already exists.";
    }

    return res.status(500).json({
      success: false,
      error: clientMessage,
      details: error?.message,
      code: error?.code,
      stack: process.env.NODE_ENV !== "production" ? error?.stack : undefined
    });
  }
});

// POST: Activate Flow
router.post("/flows/:id/activate", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { id } = req.params;

    const targetFlow = await prisma.flow.findFirst({
      where: { id: id as string, organizationId },
    });

    if (!targetFlow) {
      return res.status(404).json({ error: "Flow not found" });
    }

    // Deactivate ALL other flows for the exact SAME platform
    await prisma.flow.updateMany({
      where: {
        organizationId,
        platform: targetFlow.platform,
        isActive: true,
      },
      data: { isActive: false, status: "Published" },
    });

    const updatedFlow = await prisma.flow.update({
      where: { id: id as string },
      data: { isActive: true, status: "Active" },
    });

    const io = req.app.get("io");
    if (io) {
      io.to(organizationId).emit("flow-activated", updatedFlow);
      io.to(organizationId).emit("flow-updated", updatedFlow);
    }

    return res.status(200).json({ message: "Flow activated successfully", data: updatedFlow });
  } catch (error: any) {
    console.error("Error activating flow:", error);
    return res.status(500).json({ error: "Failed to activate flow", details: error.message });
  }
});

// POST: Archive Flow
router.post("/flows/:id/archive", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { id } = req.params;

    const existingFlow = await prisma.flow.findFirst({
      where: { id: id as string, organizationId },
    });
    if (!existingFlow) {
      return res.status(404).json({ error: "Flow not found or access denied" });
    }

    const updatedFlow = await prisma.flow.update({
      where: { id: id as string },
      data: { isActive: false, status: "Archived" },
    });

    const io = req.app.get("io");
    if (io) {
      io.to(organizationId).emit("flow-updated", updatedFlow);
    }

    return res.status(200).json({ message: "Flow archived successfully", data: updatedFlow });
  } catch (error: any) {
    console.error("Error archiving flow:", error);
    return res.status(500).json({ error: "Failed to archive flow", details: error.message });
  }
});

// POST: Duplicate Flow
router.post("/flows/:id/duplicate", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { id } = req.params;

    const originalFlow = await prisma.flow.findFirst({
      where: { id: id as string, organizationId },
    });

    if (!originalFlow) {
      return res.status(404).json({ error: "Original flow not found" });
    }

    const duplicatedFlow = await prisma.flow.create({
      data: {
        organizationId,
        name: `${originalFlow.name} (Copy)`,
        description: originalFlow.description,
        category: originalFlow.category,
        platform: originalFlow.platform,
        status: "Draft",
        isActive: false,
        isDefault: false,
        graphJson: originalFlow.graphJson as any,
      },
    });

    const io = req.app.get("io");
    if (io) {
      io.to(organizationId).emit("flow-created", duplicatedFlow);
    }

    return res.status(200).json({ message: "Flow duplicated successfully", data: duplicatedFlow });
  } catch (error: any) {
    console.error("Error duplicating flow:", error);
    return res.status(500).json({ error: "Failed to duplicate flow", details: error.message });
  }
});

// DELETE: Delete Flow
router.delete("/flows/:id", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { id } = req.params;

    const existingFlow = await prisma.flow.findFirst({
      where: { id: id as string, organizationId },
    });
    if (!existingFlow) {
      return res.status(404).json({ error: "Flow not found or access denied" });
    }

    const deletedFlow = await prisma.flow.delete({
      where: { id: id as string },
    });

    const io = req.app.get("io");
    if (io) {
      io.to(organizationId).emit("flow-deleted", { id });
    }

    return res.status(200).json({ message: "Flow deleted successfully", data: deletedFlow });
  } catch (error: any) {
    console.error("Error deleting flow:", error);
    return res.status(500).json({ error: "Failed to delete flow", details: error.message });
  }
});

// POST: Generate Flow via AI (Groq)
router.post("/flows/generate", async (req: Request, res: Response) => {
  try {
    const { prompt, platform } = req.body;

    if (!prompt) {
      return res.status(400).json({ error: "Missing required field: prompt" });
    }

    const flowPlatform = platform === "youtube" ? "youtube" : platform === "instagram" ? "instagram" : "whatsapp";
    const generatedGraph = await generateFlow(prompt, flowPlatform);

    return res.status(200).json({
      success: true,
      flow: generatedGraph
    });
  } catch (error: any) {
    console.error("Error generating flow:", error);
    if (error.message && error.message.includes("Schema validation failed")) {
      return res.status(422).json({ error: error.message, details: error.message });
    }
    return res.status(500).json({ error: error.message, details: error.message });
  }
});

// GET: Fetch WhatsApp Config credentials
router.get("/config", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);

    let config = await prisma.whatsAppConfig.findFirst({
      where: { organizationId, isActive: true },
      orderBy: { isDefault: "desc" },
    });

    if (!config) {
      config = await prisma.whatsAppConfig.create({
        data: {
          organizationId,
          phoneNumberId: "",
          wabaId: "",
          accessToken: "",
          isDefault: true,
        },
      });
    }

    return res.status(200).json(config);
  } catch (error: any) {
    console.error("Error fetching config:", error);
    return res.status(500).json({ error: "Failed to fetch config", details: error.message });
  }
});

// POST: Update WhatsApp Config credentials
router.post("/config", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { phoneNumberId, wabaId, accessToken } = req.body;

    const existing = await prisma.whatsAppConfig.findFirst({
      where: { organizationId, phoneNumberId: phoneNumberId || undefined },
    });

    let config;
    if (existing) {
      config = await prisma.whatsAppConfig.update({
        where: { id: existing.id },
        data: {
          ...(phoneNumberId !== undefined && { phoneNumberId }),
          ...(wabaId !== undefined && { wabaId }),
          ...(accessToken !== undefined && { accessToken }),
        },
      });
    } else {
      const existingCount = await prisma.whatsAppConfig.count({ where: { organizationId } });
      config = await prisma.whatsAppConfig.create({
        data: {
          organizationId,
          phoneNumberId: phoneNumberId || "",
          wabaId: wabaId || "",
          accessToken: accessToken || "",
          isDefault: existingCount === 0,
        },
      });
    }

    return res.status(200).json({ message: "WhatsApp configuration updated successfully", data: config });
  } catch (error: any) {
    console.error("Error updating config:", error);
    return res.status(500).json({ error: "Failed to update config", details: error.message });
  }
});

// GET: Fetch Instagram Config credentials & live Meta account metrics
router.get("/instagram/config", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);

    if (!organizationId) {
      return res.status(200).json({
        config: null,
        accounts: [],
        liveProfile: null
      });
    }

    // Verify organization exists first
    const org = await prisma.organization.findUnique({
      where: { id: organizationId }
    });

    if (!org) {
      return res.status(200).json({
        config: null,
        accounts: [],
        liveProfile: null
      });
    }

    let accounts = await prisma.instagramConfig.findMany({
      where: { organizationId, isActive: true },
      orderBy: { createdAt: "desc" },
    });

    const config = accounts.find((a) => a.isDefault) || accounts[0] || null;

    let liveProfile: { followers_count?: number; media_count?: number; username?: string; name?: string; profile_picture_url?: string; biography?: string; id?: string } | null = null;

    if (config?.pageAccessToken && config?.instagramAccountId) {
      try {
        const metaRes = await fetch(
          `https://graph.facebook.com/v21.0/${config.instagramAccountId}?fields=id,username,name,profile_picture_url,biography,followers_count,media_count&access_token=${config.pageAccessToken}`
        );
        if (metaRes.ok) {
          const metaData = await metaRes.json();
          liveProfile = metaData;

          // If Meta returns fresh profile picture or details, update DB & in-memory objects
          if (metaData.profile_picture_url && metaData.profile_picture_url !== config.profilePic) {
            await prisma.instagramConfig.update({
              where: { id: config.id },
              data: {
                profilePic: metaData.profile_picture_url,
                ...(metaData.username ? { username: metaData.username } : {}),
                ...(metaData.name ? { name: metaData.name } : {}),
              },
            }).catch((err) => console.warn("Could not update IG profile pic:", err));
            config.profilePic = metaData.profile_picture_url;
            if (metaData.username) config.username = metaData.username;
            if (metaData.name) config.name = metaData.name;

            const matchedAcc = accounts.find((a) => a.id === config.id);
            if (matchedAcc) {
              matchedAcc.profilePic = metaData.profile_picture_url;
              if (metaData.username) matchedAcc.username = metaData.username;
              if (metaData.name) matchedAcc.name = metaData.name;
            }
          }
        } else {
          const errData = await metaRes.json().catch(() => ({}));
          console.warn("[IG TOKEN VALIDATION] Meta returned non-200:", errData);
          if (errData?.error?.code === 190) {
            console.warn(`[IG TOKEN INVALID] Token for IG account ${config.instagramAccountId} has been revoked or expired.`);
            await prisma.instagramConfig.update({
              where: { id: config.id },
              data: { isActive: false }
            }).catch(() => {});
            return res.status(200).json({
              config: null,
              accounts: accounts.filter((a) => a.id !== config.id),
              liveProfile: null,
              disconnected: true
            });
          }
        }
      } catch (e) {
        console.warn("Could not fetch live Graph API stats:", e);
      }
    }

    return res.status(200).json({
      config,
      accounts,
      liveProfile: liveProfile || null
    });
  } catch (error: any) {
    console.error("Error fetching Instagram config:", error);
    return res.status(500).json({ error: "Failed to fetch Instagram config", details: error.message });
  }
});

export async function syncAllInstagramAccountsForToken(organizationId: string, accessToken: string) {
  try {
    const appId = process.env.META_APP_ID || "36702477879366478";
    const appSecret = process.env.META_APP_SECRET || "31a42564bf74d77abc944800042fad9a";

    const discoveredIgIds = new Set<string>();
    const discoveredPageIds = new Set<string>(["1062234726963242"]);

    // 1. Discover Instagram Account IDs and token metadata from debug_token
    try {
      const debugRes = await axios.get("https://graph.facebook.com/v21.0/debug_token", {
        params: {
          input_token: accessToken,
          access_token: `${appId}|${appSecret}`,
        },
      });
      const data = debugRes.data?.data;
      if (data?.user_id) {
        lastMetaUserId = data.user_id;
      }
      const granularScopes = data?.granular_scopes || [];
      for (const gs of granularScopes) {
        if (gs.scope?.startsWith("instagram_") && Array.isArray(gs.target_ids)) {
          for (const tid of gs.target_ids) {
            if (tid) discoveredIgIds.add(String(tid));
          }
        }
        if (gs.scope?.startsWith("pages_") && Array.isArray(gs.target_ids)) {
          for (const tid of gs.target_ids) {
            if (tid) discoveredPageIds.add(String(tid));
          }
        }
      }
      console.log("[IG DISCOVERY] Discovered IG Account IDs from debug_token:", Array.from(discoveredIgIds));
      console.log("[IG DISCOVERY] Discovered Page IDs from debug_token:", Array.from(discoveredPageIds));
    } catch (dbgErr: any) {
      console.warn("[IG DISCOVERY] debug_token notice:", dbgErr?.message);
    }

    // 2. Fetch Facebook Pages to retrieve Page Access Tokens
    interface PageInfo {
      id: string;
      name: string;
      access_token: string;
      igId?: string;
      igUsername?: string;
      igName?: string;
      igPic?: string;
    }
    const foundPages: PageInfo[] = [];

    // Query discovered Page IDs directly (crucial for New Page Experience where /me/accounts returns 0)
    for (const pId of Array.from(discoveredPageIds)) {
      if (foundPages.some((p) => p.id === pId)) continue;
      try {
        const directPRes = await fetch(
          `https://graph.facebook.com/v21.0/${pId}?fields=id,name,access_token,instagram_business_account{id,username,name,profile_picture_url}&access_token=${accessToken}`
        );
        if (directPRes.ok) {
          const pData = await directPRes.json();
          const ig = pData.instagram_business_account;
          foundPages.push({
            id: String(pData.id || pId),
            name: pData.name || "",
            access_token: pData.access_token || accessToken,
            igId: ig?.id ? String(ig.id) : undefined,
            igUsername: ig?.username,
            igName: ig?.name,
            igPic: ig?.profile_picture_url,
          });
          console.log(`[IG DISCOVERY] Direct Page query for ${pId} ("${pData.name}") succeeded with Page Access Token!`);
        }
      } catch (dirErr: any) {
        console.warn(`[IG DISCOVERY] Direct Page query notice for ${pId}:`, dirErr?.message);
      }
    }

    try {
      const pagesRes = await fetch(
        `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token,instagram_business_account{id,username,name,profile_picture_url}&access_token=${accessToken}`
      );
      if (pagesRes.ok) {
        const pagesData = await pagesRes.json();
        const pages = pagesData.data || [];
        console.log(`[IG DISCOVERY] /me/accounts returned ${pages.length} page(s):`, pages.map((p: any) => ({ id: p.id, name: p.name, has_token: !!p.access_token, has_ig: !!p.instagram_business_account })));

        for (const page of pages) {
          let ig = page.instagram_business_account;

          // If instagram_business_account was not expanded on /me/accounts, query page directly with page access token
          if (!ig && page.access_token && page.id) {
            try {
              const pageDirectRes = await fetch(
                `https://graph.facebook.com/v21.0/${page.id}?fields=instagram_business_account{id,username,name,profile_picture_url}&access_token=${page.access_token}`
              );
              if (pageDirectRes.ok) {
                const pageDirectData = await pageDirectRes.json();
                if (pageDirectData?.instagram_business_account) {
                  ig = pageDirectData.instagram_business_account;
                  console.log(`[IG DISCOVERY] Found linked IG account from page direct query:`, ig.id, ig.username);
                }
              }
            } catch (pErr: any) {
              console.warn(`[IG DISCOVERY] Notice querying page ${page.id} directly:`, pErr?.message);
            }
          }

          foundPages.push({
            id: String(page.id),
            name: page.name || "",
            access_token: page.access_token || accessToken,
            igId: ig?.id ? String(ig.id) : undefined,
            igUsername: ig?.username,
            igName: ig?.name,
            igPic: ig?.profile_picture_url,
          });
        }
      } else {
        console.warn("[IG DISCOVERY] /me/accounts response error:", pagesRes.status);
      }
    } catch (pageErr: any) {
      console.warn("[IG DISCOVERY] /me/accounts fetch error:", pageErr?.message);
    }

    // 3. Match Pages to Instagram Accounts and upsert
    // Case A: Page directly specifies instagram_business_account
    for (const page of foundPages) {
      if (page.igId) {
        discoveredIgIds.add(page.igId);
        const username = page.igUsername || "";
        const name = page.igName || page.name || "";
        const profilePic = page.igPic || "";

        // Ensure single organization ownership: deactivate this IG account if claimed by any other org
        await prisma.instagramConfig.updateMany({
          where: {
            instagramAccountId: page.igId,
            organizationId: { not: organizationId }
          },
          data: { isActive: false }
        });

        const existingCount = await prisma.instagramConfig.count({ where: { organizationId } });
        const existing = await prisma.instagramConfig.findFirst({
          where: { organizationId, instagramAccountId: page.igId }
        });

        if (existing) {
          await prisma.instagramConfig.update({
            where: { id: existing.id },
            data: {
              pageId: page.id,
              pageAccessToken: page.access_token,
              username: username || existing.username,
              name: name || existing.name,
              profilePic: profilePic || existing.profilePic,
              isActive: true,
            }
          });
        } else {
          await prisma.instagramConfig.create({
            data: {
              organizationId,
              instagramAccountId: page.igId,
              pageId: page.id,
              pageAccessToken: page.access_token,
              username: username || `ig_${page.igId.slice(-4)}`,
              name,
              profilePic,
              isDefault: existingCount === 0,
              isActive: true,
            }
          });
        }
        console.log(`[IG DISCOVERY] Synced IG account @${username} (${page.igId}) with Page "${page.name}" (${page.id}) and Page Access Token!`);

        // Automatically subscribe both the Facebook Page AND the Instagram account to Meta Webhooks for live DMs, postbacks, reactions, and comments
        // Note: For Instagram Messaging, Meta requires POST /{page-id}/subscribed_apps with Page Access Token!
        try {
          // 1. Subscribe Facebook Page (Essential for Instagram Messenger webhooks)
          await axios.post(`https://graph.facebook.com/v21.0/${page.id}/subscribed_apps`, null, {
            params: {
              subscribed_fields: "messages,messaging_postbacks,message_reactions,feed,conversations",
              access_token: page.access_token,
            },
          });
          console.log(`[IG WEBHOOK] Successfully subscribed Facebook Page ${page.id} to live webhooks!`);
        } catch (pageSubErr: any) {
          console.warn(`[IG WEBHOOK] Notice subscribing Facebook Page ${page.id}:`, pageSubErr?.response?.data || pageSubErr.message);
        }

        try {
          // 2. Subscribe Instagram Account (For Instagram graph webhooks: comments, mentions, DMs)
          await axios.post(`https://graph.facebook.com/v21.0/${page.igId}/subscribed_apps`, null, {
            params: {
              subscribed_fields: "messages,messaging_postbacks,message_reactions,comments,mentions",
              access_token: page.access_token,
            },
          });
          console.log(`[IG WEBHOOK] Successfully subscribed Instagram Account ${page.igId} to live webhooks!`);
        } catch (subErr: any) {
          console.warn(`[IG WEBHOOK] Notice subscribing Instagram Account ${page.igId}:`, subErr?.response?.data || subErr.message);
        }
      }
    }

    // Case B: For any discovered IG accounts that were not explicitly linked to a Page yet:
    // If there is a matching Page or an available Page with a Page Access Token, assign that Page Access Token!
    for (const igAccountId of discoveredIgIds) {
      const alreadyLinked = foundPages.some((p) => p.igId === igAccountId);
      if (alreadyLinked) continue;

      // Assign the first found page (e.g. JISNU Digital Solutions) that has a Page Access Token
      const matchingPage = foundPages.find((p) => p.access_token && p.id);
      const assignedPageId = matchingPage?.id || "";
      const assignedPageToken = matchingPage?.access_token || accessToken;

      try {
        const igRes = await fetch(
          `https://graph.facebook.com/v21.0/${igAccountId}?fields=id,username,name,profile_picture_url&access_token=${assignedPageToken}`
        );
        let igData: any = {};
        if (igRes.ok) {
          igData = await igRes.json();
        } else {
          // Try with user token
          const userIgRes = await fetch(
            `https://graph.facebook.com/v21.0/${igAccountId}?fields=id,username,name,profile_picture_url&access_token=${accessToken}`
          );
          if (userIgRes.ok) igData = await userIgRes.json();
        }

        const username = igData.username || `ig_${igAccountId.slice(-4)}`;
        const name = igData.name || matchingPage?.name || username;
        const profilePic = igData.profile_picture_url || "";

        const existingCount = await prisma.instagramConfig.count({ where: { organizationId } });
        const existing = await prisma.instagramConfig.findFirst({
          where: { organizationId, instagramAccountId: igAccountId }
        });

        if (existing) {
          await prisma.instagramConfig.update({
            where: { id: existing.id },
            data: {
              pageId: assignedPageId || existing.pageId,
              pageAccessToken: assignedPageToken || existing.pageAccessToken,
              username: username || existing.username,
              name: name || existing.name,
              profilePic: profilePic || existing.profilePic,
              isActive: true,
            }
          });
        } else {
          await prisma.instagramConfig.create({
            data: {
              organizationId,
              instagramAccountId: igAccountId,
              pageId: assignedPageId,
              pageAccessToken: assignedPageToken,
              username,
              name,
              profilePic,
              isDefault: existingCount === 0,
              isActive: true,
            }
          });
        }
        console.log(`[IG DISCOVERY] Successfully synced Instagram account @${username} (${igAccountId}) with Page "${matchingPage?.name || 'none'}" (${assignedPageId}) and token!`);

        // Automatically subscribe both Facebook Page and Instagram Account to Meta Webhooks
        if (assignedPageId && assignedPageToken) {
          try {
            await axios.post(`https://graph.facebook.com/v21.0/${assignedPageId}/subscribed_apps`, null, {
              params: {
                subscribed_fields: "messages,messaging_postbacks,message_reactions,feed,conversations",
                access_token: assignedPageToken,
              },
            });
            console.log(`[IG WEBHOOK] Successfully subscribed Facebook Page ${assignedPageId} to live webhooks!`);
          } catch (pageSubErr: any) {
            console.warn(`[IG WEBHOOK] Notice subscribing Facebook Page ${assignedPageId}:`, pageSubErr?.response?.data || pageSubErr.message);
          }
        }

        try {
          await axios.post(`https://graph.facebook.com/v21.0/${igAccountId}/subscribed_apps`, null, {
            params: {
              subscribed_fields: "messages,messaging_postbacks,message_reactions,comments,mentions",
              access_token: assignedPageToken,
            },
          });
          console.log(`[IG WEBHOOK] Successfully subscribed Instagram Account ${igAccountId} to live webhooks!`);
        } catch (subErr: any) {
          console.warn(`[IG WEBHOOK] Notice subscribing Instagram Account ${igAccountId}:`, subErr?.response?.data || subErr.message);
        }
      } catch (err: any) {
        console.warn(`[IG DISCOVERY] Error fetching details for account ${igAccountId}:`, err?.message);
      }
    }

    // 4. Fallback: Direct /me query if nothing was discovered
    if (discoveredIgIds.size === 0 && foundPages.length === 0) {
      try {
        let igUserRes = await fetch(
          `https://graph.facebook.com/v21.0/me?fields=id,username,name,profile_picture_url&access_token=${accessToken}`
        );
        if (!igUserRes.ok) {
          igUserRes = await fetch(
            `https://graph.instagram.com/v21.0/me?fields=id,username,name,profile_picture_url&access_token=${accessToken}`
          );
        }
        if (igUserRes.ok) {
          const igData = await igUserRes.json();
          if (igData && igData.id) {
            const instagramAccountId = igData.id;
            const username = igData.username || `ig_${instagramAccountId.slice(-4)}`;
            const name = igData.name || username;
            const profilePic = igData.profile_picture_url || "";
            const existingCount = await prisma.instagramConfig.count({ where: { organizationId } });
            const existing = await prisma.instagramConfig.findFirst({
              where: { organizationId, instagramAccountId }
            });
            if (existing) {
              await prisma.instagramConfig.update({
                where: { id: existing.id },
                data: {
                  pageAccessToken: existing.pageAccessToken || accessToken,
                  username: username || existing.username,
                  name: name || existing.name,
                  profilePic: profilePic || existing.profilePic,
                  isActive: true
                }
              });
            } else {
              await prisma.instagramConfig.create({
                data: {
                  organizationId,
                  instagramAccountId,
                  pageId: "",
                  pageAccessToken: accessToken,
                  username,
                  name,
                  profilePic,
                  isDefault: existingCount === 0,
                  isActive: true
                }
              });
            }
          }
        }
      } catch (directErr) {
        console.warn("[IG DIRECT USER SYNC NOTICE]:", directErr);
      }
    }
  } catch (err: any) {
    console.warn("[MULTI-IG SYNC] Auto-sync notice:", err?.message);
  }
}

// GET: All linked Instagram accounts with live profile picture validation
router.get("/instagram/accounts", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    let accounts = await prisma.instagramConfig.findMany({
      where: { organizationId, isActive: true },
      orderBy: { createdAt: "desc" },
    });

    // Refresh live profile pictures and names from Meta Graph API
    await Promise.all(
      accounts.map(async (acc) => {
        if (acc.pageAccessToken && acc.instagramAccountId) {
          try {
            const metaRes = await fetch(
              `https://graph.facebook.com/v21.0/${acc.instagramAccountId}?fields=id,username,name,profile_picture_url&access_token=${acc.pageAccessToken}`
            );
            if (metaRes.ok) {
              const metaData = await metaRes.json();
              if (metaData.profile_picture_url && metaData.profile_picture_url !== acc.profilePic) {
                await prisma.instagramConfig.update({
                  where: { id: acc.id },
                  data: {
                    profilePic: metaData.profile_picture_url,
                    ...(metaData.username ? { username: metaData.username } : {}),
                    ...(metaData.name ? { name: metaData.name } : {}),
                  },
                }).catch(() => {});
                acc.profilePic = metaData.profile_picture_url;
                if (metaData.username) acc.username = metaData.username;
                if (metaData.name) acc.name = metaData.name;
              }
            }
          } catch (e) {}
        }
      })
    );

    return res.status(200).json({ success: true, accounts });
  } catch (error: any) {
    return res.status(500).json({ error: "Failed to fetch Instagram accounts", details: error.message });
  }
});

// GET: Dynamic Instagram Profile Picture Proxy / Redirect
router.get("/instagram/profile-picture", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { accountId } = req.query;

    const config = accountId
      ? await prisma.instagramConfig.findUnique({ where: { id: String(accountId) } })
      : await prisma.instagramConfig.findFirst({
          where: { organizationId, isActive: true },
          orderBy: { isDefault: "desc" },
        });

    if (!config || !config.instagramAccountId || !config.pageAccessToken) {
      return res.status(404).json({ error: "Instagram account not configured" });
    }

    // Always fetch the freshest non-expired URL from Meta
    const metaRes = await fetch(
      `https://graph.facebook.com/v21.0/${config.instagramAccountId}?fields=profile_picture_url&access_token=${config.pageAccessToken}`
    );

    if (metaRes.ok) {
      const metaData = await metaRes.json();
      if (metaData.profile_picture_url) {
        if (metaData.profile_picture_url !== config.profilePic) {
          prisma.instagramConfig.update({
            where: { id: config.id },
            data: { profilePic: metaData.profile_picture_url },
          }).catch(() => {});
        }
        return res.redirect(metaData.profile_picture_url);
      }
    }

    if (config.profilePic) {
      return res.redirect(config.profilePic);
    }

    return res.status(404).json({ error: "Profile picture not found" });
  } catch (err: any) {
    return res.status(500).json({ error: "Failed to fetch profile picture", details: err?.message });
  }
});

// POST: Set default Instagram account
router.post("/instagram/set-default", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { accountId } = req.body;

    if (!accountId) return res.status(400).json({ error: "Missing accountId" });

    await prisma.instagramConfig.updateMany({
      where: { organizationId },
      data: { isDefault: false },
    });

    const updated = await prisma.instagramConfig.update({
      where: { id: accountId },
      data: { isDefault: true },
    });

    return res.status(200).json({ success: true, message: "Default Instagram account set", activeAccount: updated });
  } catch (error: any) {
    return res.status(500).json({ error: "Failed to set default Instagram account", details: error.message });
  }
});

// POST: Update or Connect Instagram Config credentials
router.post("/instagram/config", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { instagramAccountId, pageId, pageAccessToken, username, name } = req.body;

    if (!instagramAccountId) {
      return res.status(400).json({ error: "Instagram Account ID is required" });
    }

    // Try fetching profile details from Meta Graph API
    let metaUsername = username || "";
    let metaName = name || "";
    let profilePic = "";
    if (pageAccessToken && instagramAccountId) {
      try {
        const metaRes = await fetch(
          `https://graph.facebook.com/v19.0/${instagramAccountId}?fields=username,name,profile_picture_url&access_token=${pageAccessToken}`
        );
        if (metaRes.ok) {
          const metaData = await metaRes.json();
          if (metaData.username) metaUsername = metaData.username;
          if (metaData.name) metaName = metaData.name;
          if (metaData.profile_picture_url) profilePic = metaData.profile_picture_url;
        }
      } catch (err) {
        console.warn("Could not auto-fetch IG username details:", err);
      }
    }

    const existingCount = await prisma.instagramConfig.count({ where: { organizationId } });
    const isFirst = existingCount === 0;

    const existing = await prisma.instagramConfig.findFirst({
      where: { organizationId, instagramAccountId },
    });

    let config;
    if (existing) {
      config = await prisma.instagramConfig.update({
        where: { id: existing.id },
        data: {
          pageId: pageId || existing.pageId,
          pageAccessToken: pageAccessToken || existing.pageAccessToken,
          ...(metaUsername && { username: metaUsername }),
          ...(metaName && { name: metaName }),
          ...(profilePic && { profilePic }),
          isActive: true,
        },
      });
    } else {
      config = await prisma.instagramConfig.create({
        data: {
          organizationId,
          instagramAccountId,
          pageId: pageId || "",
          pageAccessToken: pageAccessToken || "",
          username: metaUsername || `ig_${instagramAccountId.slice(-4)}`,
          name: metaName || "",
          profilePic,
          isDefault: isFirst,
          isActive: true,
        },
      });
    }

    return res.status(200).json({ message: "Instagram configuration updated successfully", data: config });
  } catch (error: any) {
    console.error("Error updating Instagram config:", error);
    return res.status(500).json({ error: "Failed to update Instagram config", details: error.message });
  }
});

let lastMetaUserId: string = "122186284394621684";

// POST: Exchange code from Meta Instagram Login / Embedded Signup for system access token and sync IG accounts
router.post("/instagram/embedded-signup/callback", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { code, accessToken: directAccessToken, redirectUri, source } = req.body;

    if (!code && !directAccessToken) {
      return res.status(400).json({ error: "Missing authorization code or access token from Meta" });
    }

    const appId = process.env.META_APP_ID || "36702477879366478";
    const appSecret = process.env.META_APP_SECRET || "31a42564bf74d77abc944800042fad9a";

    let accessToken = directAccessToken || "";

    if (!accessToken && code) {
      // If request explicitly provided a non-empty redirectUri (from popup OAuth flow)
      const isPopupFlow = source === "popup" && Boolean(redirectUri);

      if (isPopupFlow) {
        // Flow A: Popup OAuth Dialog code requires exact matching redirect_uri
        try {
          console.log(`[IG EMBEDDED SIGNUP] Exchanging popup code with redirect_uri: ${redirectUri}`);
          const tokenResponse = await axios.get("https://graph.facebook.com/v21.0/oauth/access_token", {
            params: {
              client_id: appId,
              client_secret: appSecret,
              code: code,
              redirect_uri: redirectUri,
            },
          });
          accessToken = tokenResponse.data.access_token;
        } catch (err1: any) {
          console.warn("[IG EMBEDDED SIGNUP] Popup token exchange fallback without redirect_uri...", err1?.response?.data?.error?.message);
          const tokenResponse = await axios.get("https://graph.facebook.com/v21.0/oauth/access_token", {
            params: {
              client_id: appId,
              client_secret: appSecret,
              code: code,
            },
          });
          accessToken = tokenResponse.data.access_token;
        }
      } else {
        // Flow B: Native FB.login JS SDK code (must NOT pass redirect_uri)
        try {
          console.log("[IG EMBEDDED SIGNUP] Exchanging FB.login JS SDK code (no redirect_uri)...");
          const tokenResponse = await axios.get("https://graph.facebook.com/v21.0/oauth/access_token", {
            params: {
              client_id: appId,
              client_secret: appSecret,
              code: code,
            },
          });
          accessToken = tokenResponse.data.access_token;
        } catch (err1: any) {
          console.warn("[IG EMBEDDED SIGNUP] SDK token exchange fallback with redirect_uri...", err1?.response?.data?.error?.message);
          const fallbackUri = redirectUri || "https://crm.jisnudigital.com/settings?tab=instagram";
          const tokenResponse = await axios.get("https://graph.facebook.com/v21.0/oauth/access_token", {
            params: {
              client_id: appId,
              client_secret: appSecret,
              code: code,
              redirect_uri: fallbackUri,
            },
          });
          accessToken = tokenResponse.data.access_token;
        }
      }
    }

    if (!accessToken) {
      return res.status(400).json({ error: "Failed to obtain access token from Meta Graph API" });
    }

    // Upgrade user access token to a 60-day long-lived access token
    try {
      const longLivedResponse = await axios.get("https://graph.facebook.com/v21.0/oauth/access_token", {
        params: {
          grant_type: "fb_exchange_token",
          client_id: appId,
          client_secret: appSecret,
          fb_exchange_token: accessToken,
        },
      });
      if (longLivedResponse.data?.access_token) {
        accessToken = longLivedResponse.data.access_token;
        console.log("[IG EMBEDDED SIGNUP] Successfully upgraded to long-lived access token!");
      }
    } catch (llErr: any) {
      console.warn("[IG EMBEDDED SIGNUP] Long-lived token exchange notice:", llErr?.response?.data?.error?.message || llErr.message);
    }

    // Query granted permissions from Meta Graph API for App Review compliance & validation
    let grantedPermissions: string[] = [];
    let declinedPermissions: string[] = [];
    try {
      const permRes = await axios.get("https://graph.facebook.com/v21.0/me/permissions", {
        params: { access_token: accessToken },
      });
      const perms = permRes.data?.data || [];
      grantedPermissions = perms.filter((p: any) => p.status === "granted").map((p: any) => p.permission);
      declinedPermissions = perms.filter((p: any) => p.status === "declined").map((p: any) => p.permission);
      console.log("[IG EMBEDDED SIGNUP] Granted permissions:", grantedPermissions);
      if (declinedPermissions.length > 0) {
        console.warn("[IG EMBEDDED SIGNUP] User declined permissions:", declinedPermissions);
      }
    } catch (permErr: any) {
      console.warn("[IG EMBEDDED SIGNUP] Failed to query /me/permissions:", permErr?.message);
    }

    await syncAllInstagramAccountsForToken(organizationId, accessToken);

    const config = await prisma.instagramConfig.findFirst({
      where: { organizationId, isActive: true },
      orderBy: { createdAt: "desc" },
    });

    return res.status(200).json({
      success: true,
      message: "Instagram Business Account connected successfully via Meta!",
      config,
      grantedPermissions,
      declinedPermissions,
    });
  } catch (error: any) {
    console.error("Error processing Meta Instagram Embedded Signup callback:", error?.response?.data || error.message);
    return res.status(500).json({
      error: "Failed to connect Instagram account",
      details: error?.response?.data || error.message,
    });
  }
});

// GET: Fetch real-time Meta permissions for connected Instagram account
router.get("/instagram/permissions", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { accountId } = req.query;

    const config = accountId
      ? await prisma.instagramConfig.findUnique({ where: { id: String(accountId) } })
      : await prisma.instagramConfig.findFirst({
          where: { organizationId, isActive: true },
          orderBy: { isDefault: "desc" },
        });

    if (!config || !config.pageAccessToken) {
      return res.status(404).json({ error: "No connected Instagram account found with active access token." });
    }

    const appId = process.env.META_APP_ID || "36702477879366478";
    const appSecret = process.env.META_APP_SECRET || "31a42564bf74d77abc944800042fad9a";
    const token = config.pageAccessToken;

    // Use Meta debug_token endpoint - works universally for Page Access Tokens and User Access Tokens
    const debugRes = await axios.get("https://graph.facebook.com/v21.0/debug_token", {
      params: {
        input_token: token,
        access_token: `${appId}|${appSecret}`,
      },
    });

    const tokenData = debugRes.data?.data || {};
    const granted: string[] = tokenData.scopes || [];

    const REQUIRED_SCOPES = [
      "instagram_basic",
      "instagram_manage_messages",
    ];

    const missingRequired = REQUIRED_SCOPES.filter((s) => !granted.includes(s));

    return res.status(200).json({
      success: true,
      isValid: tokenData.is_valid ?? true,
      tokenType: tokenData.type || "PAGE",
      expiresAt: tokenData.expires_at,
      dataAccessExpiresAt: tokenData.data_access_expires_at,
      granted,
      missingRequired,
      allRequiredGranted: missingRequired.length === 0,
      account: {
        id: config.id,
        username: config.username,
        name: config.name,
        instagramAccountId: config.instagramAccountId,
        pageId: config.pageId,
      },
    });
  } catch (error: any) {
    console.error("Error fetching Instagram permissions:", error?.response?.data || error.message);
    return res.status(500).json({
      error: "Failed to inspect Instagram permissions",
      details: error?.response?.data || error.message,
    });
  }
});

// POST: Reset / prepare for Meta authorization
router.post("/instagram/reset-auth", async (req: Request, res: Response) => {
  return res.status(200).json({
    success: true,
    message: "Ready for login flow.",
  });
});

// POST: Revoke Meta permissions for connected account to force a fresh consent dialog (for App Review & Testing)
router.post("/instagram/revoke-permissions", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { accountId } = req.body;

    const config = accountId
      ? await prisma.instagramConfig.findUnique({ where: { id: String(accountId) } })
      : await prisma.instagramConfig.findFirst({
          where: { organizationId, isActive: true },
          orderBy: { isDefault: "desc" },
        });

    if (!config || !config.pageAccessToken) {
      return res.status(404).json({ error: "No connected Instagram account found to revoke permissions." });
    }

    const appId = process.env.META_APP_ID || "36702477879366478";
    const appSecret = process.env.META_APP_SECRET || "31a42564bf74d77abc944800042fad9a";

    try {
      // First inspect debug_token to get user_id if available
      const debugRes = await axios.get("https://graph.facebook.com/v21.0/debug_token", {
        params: {
          input_token: config.pageAccessToken,
          access_token: `${appId}|${appSecret}`,
        },
      });
      const userId = debugRes.data?.data?.user_id;
      if (userId) {
        await axios.delete(`https://graph.facebook.com/v21.0/${userId}/permissions`, {
          params: { access_token: `${appId}|${appSecret}` },
        });
        console.log("[IG REVOKE] Successfully revoked Meta permissions for user:", userId);
      }
    } catch (revokeErr: any) {
      console.warn("[IG REVOKE] Meta Graph API revoke notice:", revokeErr?.response?.data || revokeErr.message);
    }

    // Delete record from database so a completely fresh reconnect can be tested
    await prisma.instagramConfig.delete({ where: { id: config.id } });

    return res.status(200).json({
      success: true,
      message: "Meta permissions successfully revoked. The next login will force Meta's full permission granting dialog.",
    });
  } catch (error: any) {
    console.error("Error revoking Instagram permissions:", error?.response?.data || error.message);
    return res.status(500).json({
      error: "Failed to revoke Instagram permissions",
      details: error?.response?.data || error.message,
    });
  }
});

// POST: Disconnect an Instagram Account
router.post("/instagram/disconnect", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { accountId, instagramAccountId } = req.body || {};

    let config = null;

    // 1. Try finding by accountId (matches database id or instagramAccountId)
    if (accountId) {
      config = await prisma.instagramConfig.findFirst({
        where: {
          OR: [
            { id: String(accountId) },
            { instagramAccountId: String(accountId) }
          ]
        }
      });
    }

    // 2. Try finding by instagramAccountId
    if (!config && instagramAccountId) {
      config = await prisma.instagramConfig.findFirst({
        where: { instagramAccountId: String(instagramAccountId) }
      });
    }

    // 3. Try finding for this organization (default first)
    if (!config) {
      config = await prisma.instagramConfig.findFirst({
        where: { organizationId, isDefault: true },
      });
    }

    // 4. Try finding any config for this organization
    if (!config) {
      config = await prisma.instagramConfig.findFirst({
        where: { organizationId },
        orderBy: { createdAt: "desc" },
      });
    }

    if (config) {
      // 1. Cleanly unsubscribe app from Meta webhooks
      if (config.pageAccessToken && config.pageId) {
        try {
          await axios.delete(`https://graph.facebook.com/v21.0/${config.pageId}/subscribed_apps`, {
            params: { access_token: config.pageAccessToken }
          }).catch(() => {});
        } catch (subErr) {}
      }

      // 2. Account removed from CRM
      await prisma.instagramConfig.delete({ where: { id: config.id } });

      const remaining = await prisma.instagramConfig.findFirst({
        where: { organizationId: config.organizationId },
        orderBy: { createdAt: "desc" },
      });
      if (remaining) {
        await prisma.instagramConfig.update({
          where: { id: remaining.id },
          data: { isDefault: true },
        });
      }
    }

    return res.status(200).json({
      success: true,
      message: "Instagram account disconnected successfully.",
    });
  } catch (error: any) {
    console.error("Error disconnecting Instagram:", error);
    return res.status(500).json({ error: "Failed to disconnect Instagram account", details: error.message });
  }
});

// GET /api/admin/instagram/sync-conversations
// Sync past and current Instagram conversations/DMs from Meta Graph API
router.get("/instagram/sync-conversations", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { accountId } = req.query;

    let igConfig = null;
    if (accountId) {
      igConfig = await prisma.instagramConfig.findFirst({
        where: {
          organizationId,
          isActive: true,
          OR: [
            { id: String(accountId) },
            { instagramAccountId: String(accountId) }
          ]
        }
      });
    }

    if (!igConfig) {
      igConfig = await prisma.instagramConfig.findFirst({
        where: { organizationId, isActive: true },
        orderBy: { isDefault: "desc" },
      });
    }

    if (!igConfig || !igConfig.pageAccessToken) {
      return res.status(400).json({ success: false, error: "No active Instagram account with access token found" });
    }

    const token = igConfig.pageAccessToken;
    const igAccountId = igConfig.instagramAccountId;
    const pageId = igConfig.pageId;

    let syncedCount = 0;

    // 1. Query Meta Graph API for Instagram conversations:
    // Can query /{pageId}/conversations?platform=instagram or /me/conversations?platform=instagram
    const candidates = [pageId, "me"].filter(Boolean);
    let convList: any[] = [];

    for (const targetId of candidates) {
      try {
        const resp = await axios.get(`https://graph.facebook.com/v21.0/${targetId}/conversations`, {
          params: {
            platform: "instagram",
            fields: "id,updated_time,participants,messages{id,created_time,from,to,message}",
            access_token: token,
          },
        });
        if (resp.data?.data && Array.isArray(resp.data.data)) {
          convList = resp.data.data;
          break;
        }
      } catch (err: any) {
        console.warn(`[IG SYNC DMS] Query on ${targetId}/conversations notice:`, err?.response?.data?.error?.message || err.message);
      }
    }

    for (const c of convList) {
      const participants = c.participants?.data || [];
      // Find customer (participant who is NOT our igAccountId)
      const customer = participants.find((p: any) => p.id !== igAccountId && p.id !== pageId) || participants[0];
      if (!customer) continue;

      const customerPhone = customer.id;
      const customerName = customer.username ? `@${customer.username}` : customer.name || `Instagram User (${customerPhone.slice(-4)})`;

      let conversation = await prisma.conversation.findFirst({
        where: {
          organizationId,
          platform: "instagram",
          customerPhone,
          OR: [
            { accountHandle: igConfig.username || igAccountId },
            { accountHandle: igAccountId },
            ...(igConfig.username ? [{ accountHandle: igConfig.username }] : []),
            { accountHandle: null }
          ]
        }
      });

      if (!conversation) {
        conversation = await prisma.conversation.create({
          data: {
            organizationId,
            platform: "instagram",
            customerPhone,
            customerName,
            accountHandle: igConfig.username || igAccountId,
            isBotPaused: false,
          }
        });
      }

      // Sync recent messages
      const msgs = c.messages?.data || [];
      for (const m of msgs) {
        const mid = m.id;
        const exists = await prisma.message.findFirst({
          where: { waMessageId: mid }
        });
        if (!exists) {
          const isOutbound = m.from?.id === igAccountId || m.from?.id === pageId;
          await prisma.message.create({
            data: {
              conversationId: conversation.id,
              direction: isOutbound ? "outbound" : "inbound",
              messageType: "text",
              content: m.message || "",
              waMessageId: mid,
              status: isOutbound ? "sent" : "delivered",
              createdAt: m.created_time ? new Date(m.created_time) : new Date(),
              senderName: isOutbound ? (igConfig.name || "Agent") : customerName,
            }
          });
          syncedCount++;
        }
      }
    }

    return res.status(200).json({
      success: true,
      message: `Synced ${convList.length} conversations and ${syncedCount} messages from Instagram.`,
      conversationsCount: convList.length,
      syncedMessagesCount: syncedCount,
    });
  } catch (error: any) {
    console.error("[IG SYNC DMS] Error:", error.message);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// POST /api/admin/instagram/subscribe-webhooks
// Force subscribe Facebook Page & Instagram account to Meta Webhooks
router.post("/instagram/subscribe-webhooks", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { accountId } = req.body;

    let igConfig = null;
    if (accountId) {
      igConfig = await prisma.instagramConfig.findFirst({
        where: {
          organizationId,
          isActive: true,
          OR: [
            { id: String(accountId) },
            { instagramAccountId: String(accountId) }
          ]
        }
      });
    }

    if (!igConfig) {
      igConfig = await prisma.instagramConfig.findFirst({
        where: { organizationId, isActive: true },
        orderBy: { isDefault: "desc" },
      });
    }

    if (!igConfig || !igConfig.pageAccessToken) {
      return res.status(400).json({ success: false, error: "No active Instagram account found" });
    }

    const token = igConfig.pageAccessToken;
    const pageId = igConfig.pageId;
    const igAccountId = igConfig.instagramAccountId;
    const results: any = {};

    if (pageId) {
      try {
        const pageRes = await axios.post(`https://graph.facebook.com/v21.0/${pageId}/subscribed_apps`, null, {
          params: {
            subscribed_fields: "messages,messaging_postbacks,message_reactions,feed,conversations",
            access_token: token,
          },
        });
        results.pageSubscription = pageRes.data;
      } catch (err: any) {
        results.pageSubscriptionError = err?.response?.data || err.message;
      }
    }

    if (igAccountId) {
      try {
        const igRes = await axios.post(`https://graph.facebook.com/v21.0/${igAccountId}/subscribed_apps`, null, {
          params: {
            subscribed_fields: "messages,messaging_postbacks,message_reactions,comments,mentions",
            access_token: token,
          },
        });
        results.igSubscription = igRes.data;
      } catch (err: any) {
        results.igSubscriptionError = err?.response?.data || err.message;
      }
    }

    return res.status(200).json({
      success: true,
      message: "Webhook subscriptions requested successfully",
      details: results,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// In-memory real-time store for Instagram comments automation feed
export const instagramCommentsFeed: Array<{
  id: string;
  fromUser: string;
  commentText: string;
  createdAt: string;
  status: "ACTIVE" | "REPLIED";
  autoReplyText: string;
}> = [];

// GET: Fetch Instagram comments & automation status (guarantees latest comments on top)
router.get("/instagram/comments", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const config = await prisma.instagramConfig.findFirst({
      where: { organizationId, isActive: true },
      orderBy: { isDefault: "desc" },
    });

    const commentMap = new Map<string, any>();

    // 1. In-memory real-time comments (including webhook and simulated comments)
    for (const c of instagramCommentsFeed) {
      if (c && c.id) {
        commentMap.set(c.id, { ...c });
      }
    }

    // 2. Database audit logs (past comments captured by Comment-to-DM Engine)
    try {
      const dbLogs = await (prisma as any).instagramCommentAuditLog.findMany({
        where: { organizationId },
        orderBy: { createdAt: "desc" },
        take: 100,
      });
      for (const log of dbLogs) {
        if (log && log.commentId && !commentMap.has(log.commentId)) {
          commentMap.set(log.commentId, {
            id: log.commentId,
            fromUser: log.commenterUser || "instagram_user",
            commentText: log.commentText || "",
            createdAt: log.createdAt ? new Date(log.createdAt).toISOString() : new Date().toISOString(),
            status: log.publicReplySent ? "REPLIED" : "ACTIVE",
            autoReplyText: log.publicReplySent || "",
            mediaId: log.mediaId || "",
          });
        }
      }
    } catch (dbErr: any) {
      console.warn("Could not query instagramCommentAuditLog:", dbErr?.message);
    }

    // 3. Live Graph API comments directly on media posts
    if (config?.pageAccessToken && config?.instagramAccountId) {
      try {
        const metaRes = await fetch(
          `https://graph.facebook.com/v21.0/${config.instagramAccountId}/media?fields=id,caption,permalink,comments{id,text,username,timestamp}&access_token=${config.pageAccessToken}`
        );
        if (metaRes.ok) {
          const metaData = await metaRes.json();
          const mediaList = metaData.data || [];

          mediaList.forEach((item: any) => {
            if (item.comments && item.comments.data) {
              item.comments.data.forEach((c: any) => {
                const cId = c.id ? String(c.id) : null;
                if (cId && !commentMap.has(cId)) {
                  commentMap.set(cId, {
                    id: cId,
                    fromUser: c.username || "instagram_user",
                    commentText: c.text || "",
                    createdAt: c.timestamp ? new Date(c.timestamp).toISOString() : new Date().toISOString(),
                    status: "ACTIVE",
                    autoReplyText: "",
                    mediaId: item.id || "",
                  });
                }
              });
            }
          });
        }
      } catch (err: any) {
        console.warn("Could not fetch Graph API comments:", err?.message);
      }
    }

    // Convert map to array and STRICTLY sort descending by createdAt: Latest comment ALWAYS on top
    const liveComments = Array.from(commentMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    return res.status(200).json({
      status: "Active",
      autoReplyEnabled: true,
      defaultTemplate: "Thanks for commenting @{user}! How can we assist you today? Feel free to DM us! 🚀",
      comments: liveComments
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

// POST: Reply directly to an Instagram Comment (Meta Graph API)
router.post("/instagram/comments/reply", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { commentId, replyText } = req.body;

    if (!commentId || !replyText) {
      return res.status(400).json({ error: "commentId and replyText are required" });
    }

    const config = await prisma.instagramConfig.findFirst({
      where: { organizationId, isActive: true },
      orderBy: { isDefault: "desc" },
    });

    if (!config || !config.pageAccessToken) {
      return res.status(400).json({ error: "No active Instagram configuration or access token found for this organization" });
    }

    const replyResponse = await InstagramService.replyToComment(
      config.pageAccessToken,
      commentId,
      replyText
    );

    // Update in-memory feed if present
    const existing = instagramCommentsFeed.find(c => c.id === commentId);
    if (existing) {
      existing.status = "REPLIED";
      existing.autoReplyText = replyText;
    } else {
      instagramCommentsFeed.unshift({
        id: commentId,
        fromUser: "instagram_user",
        commentText: "User Comment",
        createdAt: new Date().toISOString(),
        status: "REPLIED",
        autoReplyText: replyText
      });
    }

    const io = req.app.get("io");
    if (io && organizationId) {
      io.to(organizationId).emit("instagram-comment-replied", { commentId, replyText, replyResponse });
    }

    return res.status(200).json({
      success: true,
      message: "Comment reply posted successfully to Instagram!",
      replyResponse,
    });
  } catch (error: any) {
    console.error("Error replying to Instagram comment:", error?.response?.data || error.message);
    return res.status(500).json({
      error: "Failed to post reply to Instagram comment",
      details: error?.response?.data || error.message,
    });
  }
});

// POST: Simulate or receive live Instagram comment & trigger auto reply
router.post("/instagram/comments/simulate", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { fromUser, commentText } = req.body;

    if (!fromUser || !commentText) {
      return res.status(400).json({ error: "fromUser and commentText are required for comment processing" });
    }

    const reply = `Thank you for your comment @${fromUser}! We appreciate your support. 🚀`;

    const newComment = {
      id: `ig_cmt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      fromUser,
      commentText,
      createdAt: new Date().toISOString(),
      status: "REPLIED" as const,
      autoReplyText: reply
    };

    // Prepend immediately to in-memory feed so it appears on top
    instagramCommentsFeed.unshift(newComment);

    const io = req.app.get("io");
    if (io && organizationId) {
      io.to(organizationId).emit("instagram-comment-received", newComment);
    }

    return res.status(200).json({
      success: true,
      message: "Comment processed successfully",
      comment: newComment
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

// POST: Start a new conversation (WhatsApp or Instagram) from CRM
router.post("/conversations/create", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { platform = "instagram", recipient, recipientName, initialMessage } = req.body;

    if (!recipient) {
      return res.status(400).json({ error: "Recipient ID or username is required" });
    }

    const cleanRecipient = String(recipient).trim().replace(/^@/, "");
    const cleanName = recipientName ? String(recipientName).trim() : cleanRecipient;

    // Check for existing conversation
    let conversation = await prisma.conversation.findFirst({
      where: {
        organizationId,
        platform,
        customerPhone: cleanRecipient
      }
    });

    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: {
          organizationId,
          platform,
          customerPhone: cleanRecipient,
          customerName: cleanName,
          isBotPaused: false
        }
      });
    }

    // If initialMessage provided, send it
    let messageResult: any = null;
    if (initialMessage && initialMessage.trim()) {
      const msgText = initialMessage.trim();
      if (platform === "instagram") {
        const igConfig = await prisma.instagramConfig.findFirst({
          where: { organizationId, isActive: true },
          orderBy: { isDefault: "desc" }
        });
        if (igConfig?.pageAccessToken) {
          try {
            messageResult = await InstagramService.sendTextMessage(
              igConfig.pageAccessToken,
              cleanRecipient,
              msgText,
              igConfig.pageId || igConfig.instagramAccountId
            );
          } catch (e: any) {
            console.warn("Notice: Initial Instagram send logged:", e?.message);
          }
        }
      }

      const newMsg = await prisma.message.create({
        data: {
          conversationId: conversation.id,
          direction: "outbound",
          content: msgText,
          messageType: "text",
          status: "delivered",
          senderName: "Agent"
        }
      });

      const io = req.app.get("io");
      if (io) {
        io.to(organizationId).emit("new-message", {
          conversationId: conversation.id,
          message: newMsg
        });
      }
    }

    return res.status(200).json({
      success: true,
      conversation,
      messageResult
    });
  } catch (error: any) {
    console.error("Error creating conversation:", error);
    return res.status(500).json({ error: "Failed to create conversation", details: error.message });
  }
});

// POST: Upload visual builder node media file
router.post("/upload", async (req: Request, res: Response) => {
  try {
    const { filename, fileBase64 } = req.body;
    if (!filename || !fileBase64) {
      return res.status(400).json({ error: "Missing filename or fileBase64" });
    }

    const privateKey = process.env.IMAGEKIT_PRIVATE_KEY;
    const urlEndpoint = process.env.IMAGEKIT_URL_ENDPOINT;

    if (!privateKey || !urlEndpoint) {
      console.error("[ADMIN UPLOAD ERROR]: IMAGEKIT_PRIVATE_KEY or IMAGEKIT_URL_ENDPOINT is missing in backend/.env");
      return res.status(500).json({
        error: "Cloud Storage Configuration Error",
        message: "ImageKit credentials are missing in backend/.env. Localhost upload fallbacks are disabled."
      });
    }

    console.log("[ADMIN UPLOAD] Uploading file to ImageKit cloud storage...");
    
    const formData = new FormData();
    formData.append("file", fileBase64);
    formData.append("fileName", filename);
    formData.append("useUniqueFileName", "true");

    const axios = require("axios");
    const token = Buffer.from(`${privateKey}:`).toString("base64");
    
    const response = await axios.post("https://upload.imagekit.io/api/v1/files/upload", formData, {
      headers: {
        Authorization: `Basic ${token}`,
      }
    });

    const publicUrl = response.data?.url;
    if (!publicUrl || publicUrl.includes("localhost")) {
      return res.status(500).json({ error: "ImageKit Upload Failed", message: "Invalid CDN URL returned by ImageKit API." });
    }

    console.log("[ADMIN UPLOAD SUCCESS]: ImageKit CDN URL:", publicUrl);
    return res.status(200).json({ url: publicUrl });
  } catch (error: any) {
    console.error("[ADMIN UPLOAD FAILED]: ImageKit upload error:", error?.response?.data || error.message || error);
    return res.status(500).json({ error: "Failed to upload file", details: error.message });
  }
});

// GET: Fetch message templates directly from Meta WABA API
router.get("/whatsapp/templates", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const rawAccountId = (req.query.accountId as string) || (req.headers["x-account-id"] as string);

    let waConfig: any = null;
    if (rawAccountId) {
      const isValid = await validateAccountOwnership(organizationId, "whatsapp", rawAccountId);
      if (isValid) {
        waConfig = await (prisma as any).whatsAppEmbeddedConfig?.findFirst({ where: { id: rawAccountId } })
          || await prisma.whatsAppConfig.findUnique({ where: { id: rawAccountId } });
      }
    }

    if (!waConfig || !waConfig.accessToken) {
      waConfig = await (prisma as any).whatsAppEmbeddedConfig?.findFirst({ where: { organizationId, isDefault: true } })
        || await prisma.whatsAppConfig.findFirst({
          where: { organizationId, isActive: true },
          orderBy: { isDefault: "desc" },
        });
    }

    if (!waConfig || !waConfig.accessToken) {
      waConfig = await (prisma as any).whatsAppEmbeddedConfig?.findFirst() || await prisma.whatsAppConfig.findFirst();
    }

    if (!waConfig?.accessToken || !waConfig?.wabaId) {
      return res.status(400).json({ error: "WhatsApp WABA ID or Access Token missing in configuration" });
    }

    console.log(`[WABA TEMPLATES] Fetching templates for Org: ${organizationId}, WABA: ${waConfig.wabaId}...`);
    const metaRes = await fetch(
      `https://graph.facebook.com/v21.0/${waConfig.wabaId}/message_templates?limit=250&access_token=${waConfig.accessToken}`
    );

    if (!metaRes.ok) {
      const errData = await metaRes.json();
      console.warn(`[WABA TEMPLATES] Error from Meta API:`, errData);
      return res.status(metaRes.status).json({ error: errData.error?.message || "Failed to fetch Meta templates" });
    }

    const data = await metaRes.json();
    console.log(`[WABA TEMPLATES] Successfully fetched ${data.data?.length || 0} templates from Meta!`);
    return res.status(200).json({ templates: data.data || [] });
  } catch (error: any) {
    console.error("Error fetching WABA templates:", error);
    return res.status(500).json({ error: "Failed to fetch templates from Meta", details: error.message });
  }
});

// POST: Submit a new WhatsApp message template to Meta for approval
router.post("/whatsapp/templates", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { accountId: bodyAccountId, name, category, language, headerType, headerText, headerMediaUrl, bodyText, footerText, buttonText, buttonUrl, sampleVariables, buttons } = req.body;
    const rawAccountId = (req.query.accountId as string) || bodyAccountId || (req.headers["x-account-id"] as string);

    if (!name || !bodyText) {
      return res.status(400).json({ error: "Template name and body text are required" });
    }

    const cleanName = name.toLowerCase().trim().replace(/[^a-z0-9_]/g, "_");

    let waConfig: any = null;
    if (rawAccountId) {
      const isValid = await validateAccountOwnership(organizationId, "whatsapp", rawAccountId);
      if (isValid) {
        waConfig = await (prisma as any).whatsAppEmbeddedConfig?.findFirst({ where: { id: rawAccountId } })
          || await prisma.whatsAppConfig.findUnique({ where: { id: rawAccountId } });
      }
    }

    if (!waConfig || !waConfig.accessToken) {
      waConfig = await (prisma as any).whatsAppEmbeddedConfig?.findFirst({ where: { organizationId, isDefault: true } })
        || await prisma.whatsAppConfig.findFirst({
          where: { organizationId, isActive: true },
          orderBy: { isDefault: "desc" },
        });
    }

    if (!waConfig?.accessToken || !waConfig?.wabaId) {
      return res.status(400).json({ error: "WhatsApp WABA ID or Access Token missing" });
    }

    const components: any[] = [];

    // Header component handling (TEXT, IMAGE, DOCUMENT, VIDEO, LOCATION, or NONE)
    const selectedHeaderType = headerType ? headerType.toUpperCase() : (headerText ? "TEXT" : "NONE");

    if (selectedHeaderType === "TEXT" && headerText && headerText.trim()) {
      const headerObj: any = {
        type: "HEADER",
        format: "TEXT",
        text: headerText.trim().substring(0, 60)
      };
      const headerMatches = headerText.match(/\{\{\d+\}\}/g);
      if (headerMatches && headerMatches.length > 0) {
        headerObj.example = {
          header_text: ["Sample Header"]
        };
      }
      components.push(headerObj);
    } else if (["IMAGE", "DOCUMENT", "VIDEO"].includes(selectedHeaderType)) {
      const headerObj: any = {
        type: "HEADER",
        format: selectedHeaderType
      };
      if (headerMediaUrl && headerMediaUrl.trim()) {
        headerObj.example = {
          header_handle: [headerMediaUrl.trim()]
        };
      } else {
        const sampleUrl = selectedHeaderType === "IMAGE"
          ? "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=600"
          : selectedHeaderType === "VIDEO"
          ? "https://www.w3schools.com/html/mov_bbb.mp4"
          : "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf";
        headerObj.example = {
          header_handle: [sampleUrl]
        };
      }
      components.push(headerObj);
    }

    // Meta Cloud API Rule (Subcode 2388299): Variables cannot be at the very start or very end of template body text.
    let sanitizedBodyText = bodyText.trim();
    if (/^\s*\{\{\d+\}\}/.test(sanitizedBodyText)) {
      sanitizedBodyText = `Hi, ${sanitizedBodyText}`;
    }
    if (/\{\{\d+\}\}\s*[\?\!\.\,]?$/.test(sanitizedBodyText)) {
      sanitizedBodyText = `${sanitizedBodyText} Please let us know.`;
    }

    // Body component with variable placeholder examples support (Meta Graph API mandate)
    const bodyObj: any = {
      type: "BODY",
      text: sanitizedBodyText
    };

    // Extract placeholders {{1}}, {{2}} to build required example body_text parameters array
    const matches = bodyText.match(/\{\{(\d+)\}\}/g);
    if (matches && matches.length > 0) {
      const nums = matches.map((m: string) => parseInt(m.replace(/\D/g, ""), 10)).filter((n: number) => !isNaN(n));
      const maxIndex = nums.length > 0 ? Math.max(...nums) : matches.length;

      const sampleParams: string[] = [];
      for (let i = 0; i < maxIndex; i++) {
        if (Array.isArray(sampleVariables) && sampleVariables[i] && String(sampleVariables[i]).trim()) {
          sampleParams.push(String(sampleVariables[i]).trim());
        } else {
          sampleParams.push(`Sample_${i + 1}`);
        }
      }
      bodyObj.example = {
        body_text: [sampleParams]
      };
    }
    components.push(bodyObj);

    // Footer component
    if (footerText && footerText.trim()) {
      components.push({
        type: "FOOTER",
        text: footerText.trim().substring(0, 60)
      });
    }

    // Button components (URL, QUICK_REPLY, PHONE_NUMBER, COPY_CODE)
    const buttonsList: any[] = [];
    if (buttons && Array.isArray(buttons)) {
      buttonsList.push(...buttons);
    } else if (buttonText && buttonText.trim()) {
      buttonsList.push({
        type: req.body.buttonType || "URL",
        text: buttonText.trim(),
        url: buttonUrl && buttonUrl.trim() ? buttonUrl.trim() : "https://www.jisnudigital.com/",
        phone_number: req.body.buttonPhoneNumber || "+919876543210",
        code: req.body.buttonCopyCode || "DISCOUNT20"
      });
    }

    if (buttonsList.length > 0) {
      components.push({
        type: "BUTTONS",
        buttons: buttonsList.map((btn: any) => {
          if (btn.type === "PHONE_NUMBER") {
            return {
              type: "PHONE_NUMBER",
              text: (btn.text || "Call Us").substring(0, 25),
              phone_number: btn.phone_number || btn.phoneNumber || "+919876543210"
            };
          }
          if (btn.type === "QUICK_REPLY") {
            return {
              type: "QUICK_REPLY",
              text: (btn.text || "Reply").substring(0, 25)
            };
          }
          if (btn.type === "COPY_CODE") {
            return {
              type: "COPY_CODE",
              example: btn.code || "OFFER20"
            };
          }
          // URL Button
          const urlObj: any = {
            type: "URL",
            text: (btn.text || "Visit Website").substring(0, 25),
            url: btn.url || "https://www.jisnudigital.com/"
          };
          if (urlObj.url.includes("{{1}}")) {
            urlObj.example = [btn.urlExample || "product-123"];
          }
          return urlObj;
        })
      });
    }

    const payload = {
      name: cleanName,
      category: category || "MARKETING",
      language: language || "en_US",
      components
    };

    const metaRes = await fetch(
      `https://graph.facebook.com/v19.0/${waConfig.wabaId}/message_templates`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${waConfig.accessToken}`
        },
        body: JSON.stringify(payload)
      }
    );

    const metaData = await metaRes.json();

    if (!metaRes.ok) {
      console.error("Meta Template Submission Error:", metaData);
      return res.status(metaRes.status).json({
        error: metaData.error?.message || "Meta Template approval request failed",
        details: metaData.error
      });
    }

    return res.status(200).json({
      success: true,
      message: "Template submitted to Meta for approval successfully!",
      template: metaData
    });
  } catch (error: any) {
    console.error("Error submitting Meta template:", error);
    return res.status(500).json({ error: "Failed to submit template to Meta", details: error.message });
  }
});

// POST: Execute WhatsApp Bulk Messaging Campaign
router.post("/whatsapp/bulk-broadcast", async (req: Request, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const { recipients, messageText, mediaUrl, templateName, sendType } = req.body;

    if (!recipients || !Array.isArray(recipients) || recipients.length === 0) {
      return res.status(400).json({ error: "Recipients array is required and must not be empty" });
    }

    if (!messageText) {
      return res.status(400).json({ error: "messageText is required for bulk messaging" });
    }

    const targetTemplate = templateName || "jisnu_official_welcome";
    const templateLang = targetTemplate === "hello_world" ? "en_US" : "en";

    const waConfig = await prisma.whatsAppConfig.findFirst({
      where: { organizationId, isActive: true },
      orderBy: { isDefault: "desc" },
    });

    const results: any[] = [];

    for (const rawItem of recipients) {
      let rawPhone = typeof rawItem === "object" ? (rawItem.phone || "") : rawItem;
      let leadName = typeof rawItem === "object" ? (rawItem.name || "") : "";

      let cleanPhone = rawPhone.toString().replace(/[^\d]/g, "").trim();
      if (!cleanPhone) continue;

      // Automatically prepend India country code 91 if a 10-digit number is provided
      if (cleanPhone.length === 10) {
        cleanPhone = `91${cleanPhone}`;
      }

      const finalName = leadName.trim() || `Lead (${cleanPhone.slice(-4)})`;

      try {
        // 1. Find or create conversation
        let conversation = await prisma.conversation.findFirst({
          where: {
            organizationId,
            platform: "whatsapp",
            customerPhone: cleanPhone
          }
        });

        if (!conversation) {
          conversation = await prisma.conversation.create({
            data: {
              organizationId,
              platform: "whatsapp",
              customerPhone: cleanPhone,
              customerName: finalName,
              isBotPaused: false
            }
          });
        } else if (leadName && (conversation.customerName || "").startsWith("Lead (")) {
          // Update customerName if name was provided
          conversation = await prisma.conversation.update({
            where: { id: conversation.id },
            data: { customerName: leadName.trim() }
          });
        }

        // 2. Dispatch via WhatsApp Cloud API service if credentials present
        let responseData: any = null;
        if (waConfig?.phoneNumberId && waConfig?.accessToken) {
          if (sendType === "custom") {
            // Send Custom CRM Portal Message (Text / PDF / Image) directly to customer
            if (mediaUrl) {
              const lowerMedia = mediaUrl.toLowerCase();
              const isPdf = lowerMedia.endsWith(".pdf") || lowerMedia.includes("/pdf") || lowerMedia.includes("document");
              const mediaType = isPdf ? "document" : "image";
              const filename = isPdf ? "Brochure.pdf" : "broadcast.jpg";

              responseData = await WhatsAppService.sendMediaMessage(
                waConfig.phoneNumberId,
                waConfig.accessToken,
                cleanPhone,
                mediaType,
                mediaUrl,
                filename,
                messageText
              );
            } else {
              responseData = await WhatsAppService.sendTextMessage(
                waConfig.phoneNumberId,
                waConfig.accessToken,
                cleanPhone,
                messageText
              );
            }
            console.log(`Custom CRM Message SENT to ${cleanPhone}:`, responseData?.messages?.[0]?.id);
          } else {
            // Dispatch chosen Meta Approved Template per lead
            try {
              responseData = await WhatsAppService.sendTemplateMessage(
                waConfig.phoneNumberId,
                waConfig.accessToken,
                cleanPhone,
                targetTemplate,
                templateLang
              );
              console.log(`Approved Template (${targetTemplate}) SENT to ${cleanPhone}:`, responseData?.messages?.[0]?.id);
            } catch (tErr: any) {
              const metaErrMsg = tErr.response?.data?.error?.message || tErr.message;
              console.warn(`Template ${targetTemplate} error for ${cleanPhone}:`, metaErrMsg);
              try {
                responseData = await WhatsAppService.sendTemplateMessage(
                  waConfig.phoneNumberId,
                  waConfig.accessToken,
                  cleanPhone,
                  "welcome_jisnu_marketing",
                  "en_US"
                );
              } catch (err: any) {
                const fallbackErrMsg = err.response?.data?.error?.message || err.message;
                console.warn(`Fallback template (welcome_jisnu_marketing) error for ${cleanPhone}:`, fallbackErrMsg);
                try {
                  // Final fallback to Meta's default pre-approved template on every WABA account
                  responseData = await WhatsAppService.sendTemplateMessage(
                    waConfig.phoneNumberId,
                    waConfig.accessToken,
                    cleanPhone,
                    "hello_world",
                    "en_US"
                  );
                  console.log(`Default Template (hello_world) SENT to ${cleanPhone}:`, responseData?.messages?.[0]?.id);
                } catch (finalErr: any) {
                  const finalMsg = finalErr.response?.data?.error?.message || finalErr.message;
                  console.warn(`Final hello_world template error for ${cleanPhone}:`, finalMsg);
                }
              }
            }
          }
        }

        const waMessageId = responseData?.messages?.[0]?.id || `bulk_${Date.now()}_${Math.random().toString(36).substring(7)}`;

        // 3. Create outbound message record in database
        const savedMessage = await prisma.message.create({
          data: {
            conversationId: conversation.id,
            direction: "outbound",
            messageType: mediaUrl ? "image" : "text",
            content: mediaUrl ? `${mediaUrl}|caption:${messageText}` : messageText,
            waMessageId,
            status: "sent",
            senderName: "Bulk Campaign"
          }
        });

        // 4. Broadcast to frontend agents via Socket.IO
        io.to(organizationId).emit("new-message", {
          conversationId: conversation.id,
          message: savedMessage
        });

        results.push({ phone: cleanPhone, status: "SENT", messageId: savedMessage.id });

        // Add 500ms delay between consecutive bulk dispatches for Meta rate queue pacing
        await new Promise((resolve) => setTimeout(resolve, 500));
      } catch (itemErr: any) {
        results.push({ phone: cleanPhone, status: "FAILED", error: itemErr.message });
      }
    }

    return res.status(200).json({
      success: true,
      totalSent: results.filter(r => r.status === "SENT").length,
      totalFailed: results.filter(r => r.status === "FAILED").length,
      details: results
    });
  } catch (error: any) {
    console.error("Error executing bulk WhatsApp broadcast:", error);
    return res.status(500).json({ error: "Failed to execute bulk broadcast", details: error.message });
  }
});

// GET: Fetch current organization's enabled modules
router.get("/organization/my-modules", async (req: Request, res: Response) => {
  try {
    const organizationId = (req.headers["x-organization-id"] as string) || (req.query.organizationId as string) || (req.body?.organizationId as string) || "";
    if (!organizationId) {
      return res.status(401).json({ error: "ORGANIZATION_REQUIRED", message: "Please log in to your organization workspace." });
    }

    let org = null;
    try {
      org = await (prisma.organization as any).findUnique({
        where: { id: organizationId },
        select: { id: true, name: true, enabledModules: true, status: true }
      });
    } catch (dbErr) {}

    if (!org) {
      return res.status(404).json({ error: "Organization not found" });
    }

    return res.status(200).json(org);
  } catch (error: any) {
    return res.status(500).json({ error: "Failed to fetch organization modules", details: error.message });
  }
});

// GET: List all organizations (Super Admin)
router.get("/organizations", async (req: Request, res: Response) => {
  try {
    const organizations = await prisma.organization.findMany({
      include: {
        users: { select: { id: true, email: true, name: true, role: true } },
        waConfigs: { select: { phoneNumberId: true, wabaId: true } },
        gmbConfigs: { select: { locationId: true, accountId: true } },
        gmailConfigs: { select: { emailAddress: true } },
        linkedInConfig: { select: { memberName: true, companyName: true } }
      },
      orderBy: { createdAt: "desc" }
    });

    return res.status(200).json(organizations);
  } catch (error: any) {
    console.error("Error listing organizations:", error);
    return res.status(500).json({ error: "Failed to list organizations", details: error.message });
  }
});

// POST: Create a new organization and default Client Admin user
router.post("/organizations", async (req: Request, res: Response) => {
  try {
    const { name, adminEmail, adminName, adminPassword, enabledModules } = req.body;

    if (!name || !adminEmail) {
      return res.status(400).json({ error: "Organization name and admin email are required" });
    }

    const defaultModules = enabledModules || [
      "whatsapp", "instagram", "gmb", "gmail", "linkedin", "youtube", "google_ads", "meta_ads", "reviews", "ai_agent", "tools"
    ];

    const organization = await (prisma.organization as any).create({
      data: {
        name,
        enabledModules: defaultModules,
        status: "ACTIVE",
        users: {
          create: {
            email: adminEmail.trim().toLowerCase(),
            name: adminName || "Client Admin",
            password: adminPassword || "admin123",
            role: "admin"
          }
        }
      },
      include: {
        users: { select: { id: true, email: true, name: true, role: true, password: true } }
      }
    });

    return res.status(201).json({ success: true, organization });
  } catch (error: any) {
    console.error("Error creating organization:", error);
    return res.status(500).json({ error: "Failed to create organization", details: error.message });
  }
});

// PUT: Update organization details and enabled modules (Super Admin Only)
router.put("/organizations/:id", async (req: Request, res: Response) => {
  try {
    const userRole = (req.headers["x-user-role"] as string) || "";
    if (userRole !== "super_admin") {
      return res.status(403).json({
        error: "ACCESS_DENIED",
        message: "Clients cannot modify workspace modules or organization access directly. Please submit a Support Ticket to request feature changes."
      });
    }

    const id = req.params.id as string;
    const { name, enabledModules, status } = req.body;

    const updatedOrg = await (prisma.organization as any).update({
      where: { id },
      data: {
        ...(name && { name }),
        ...(enabledModules && { enabledModules }),
        ...(typeof status === "string" && { status })
      },
      include: {
        users: { select: { id: true, email: true, name: true, role: true } }
      }
    });

    return res.status(200).json({ success: true, organization: updatedOrg });
  } catch (error: any) {
    console.error("Error updating organization:", error);
    return res.status(500).json({ error: "Failed to update organization", details: error.message });
  }
});

// PUT: Update organization enabled modules (compatibility endpoint - Super Admin Only)
router.put("/organizations/:id/modules", async (req: Request, res: Response) => {
  try {
    const userRole = (req.headers["x-user-role"] as string) || "";
    if (userRole !== "super_admin") {
      return res.status(403).json({
        error: "ACCESS_DENIED",
        message: "Clients cannot modify workspace modules or organization access directly. Please submit a Support Ticket to request feature changes."
      });
    }

    const id = req.params.id as string;
    const { enabledModules, status } = req.body;

    const updatedOrg = await (prisma.organization as any).update({
      where: { id },
      data: {
        ...(enabledModules && { enabledModules }),
        ...(typeof status === "string" && { status })
      }
    });

    return res.status(200).json({ success: true, organization: updatedOrg });
  } catch (error: any) {
    console.error("Error updating organization modules:", error);
    return res.status(500).json({ error: "Failed to update organization modules", details: error.message });
  }
});

// DELETE: Delete an organization
router.delete("/organizations/:id", async (req: Request, res: Response) => {
  try {
    const orgId = req.params.id as string;

    // Delete related configs/users first if not cascaded
    await prisma.user.deleteMany({ where: { organizationId: orgId } });
    await prisma.whatsAppConfig.deleteMany({ where: { organizationId: orgId } });
    await prisma.instagramConfig.deleteMany({ where: { organizationId: orgId } });
    await prisma.googleBusinessConfig.deleteMany({ where: { organizationId: orgId } });
    await prisma.gmailConfig.deleteMany({ where: { organizationId: orgId } });
    await prisma.linkedInConfig.deleteMany({ where: { organizationId: orgId } });
    
    await prisma.organization.delete({ where: { id: orgId } });

    return res.status(200).json({ success: true, message: "Organization deleted successfully" });
  } catch (error: any) {
    console.error("Error deleting organization:", error);
    return res.status(500).json({ error: "Failed to delete organization", details: error.message });
  }
});

// POST: Client Self-Signup (creates Org in PENDING_APPROVAL status)
router.post("/signup", async (req: Request, res: Response) => {
  try {
    const { companyName, name, email, password, phone } = req.body;

    if (!companyName || !email || !password) {
      return res.status(400).json({ error: "Company name, email, and password are required." });
    }

    const cleanEmail = email.trim().toLowerCase();

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email: cleanEmail }
    });

    if (existingUser) {
      return res.status(400).json({ error: "An account with this email address already exists." });
    }

    // Default modules assigned upon admin approval
    const defaultModules = [
      "whatsapp", "instagram", "gmb", "gmail", "linkedin", "youtube", "google_ads", "meta_ads", "reviews", "ai_agent", "tools"
    ];

    const organization = await (prisma.organization as any).create({
      data: {
        name: companyName.trim(),
        status: "PENDING_APPROVAL",
        enabledModules: defaultModules,
        users: {
          create: {
            email: cleanEmail,
            name: name || companyName.trim(),
            password: password,
            role: "admin"
          }
        }
      },
      include: {
        users: { select: { id: true, email: true, name: true, role: true } }
      }
    });

    return res.status(201).json({
      success: true,
      message: "Registration submitted successfully! Your account is pending Super Admin approval.",
      organization: {
        id: organization.id,
        name: organization.name,
        status: organization.status
      }
    });
  } catch (error: any) {
    console.error("Error in /signup:", error);
    return res.status(500).json({ error: "Failed to submit registration", details: error.message });
  }
});

// GET: Client Organization Profile details (for client settings & sidebar profile)
router.get("/organization/profile", async (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    if (!orgId) {
      return res.status(400).json({ error: "Organization ID is required" });
    }

    const org = await prisma.organization.findUnique({
      where: { id: orgId },
      include: {
        users: { select: { id: true, name: true, email: true, role: true, createdAt: true } },
        _count: {
          select: {
            conversations: true,
            supportTickets: true,
            aiCapturedLeads: true
          }
        }
      }
    });

    if (!org) {
      return res.status(404).json({ error: "Organization not found" });
    }

    return res.status(200).json({ success: true, organization: org });
  } catch (error: any) {
    console.error("Error fetching organization profile:", error);
    return res.status(500).json({ error: "Failed to fetch profile", details: error.message });
  }
});

// PUT: Update Client Organization Profile details
router.put("/organization/profile", async (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    if (!orgId) {
      return res.status(400).json({ error: "Organization ID is required" });
    }

    const { name } = req.body;
    const updated = await prisma.organization.update({
      where: { id: orgId },
      data: {
        ...(name && { name: name.trim() })
      }
    });

    return res.status(200).json({ success: true, organization: updated });
  } catch (error: any) {
    console.error("Error updating organization profile:", error);
    return res.status(500).json({ error: "Failed to update profile", details: error.message });
  }
});

// GET: Support Tickets (Scoped: clients see their own tickets, Super Admin sees all)
router.get("/tickets", async (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const isSuperAdmin = req.headers["x-user-role"] === "super_admin";

    const whereClause: any = {};
    if (!isSuperAdmin) {
      if (!orgId) {
        return res.status(400).json({ error: "Organization ID required" });
      }
      whereClause.organizationId = orgId;
    }

    const tickets = await prisma.supportTicket.findMany({
      where: whereClause,
      include: {
        organization: { select: { id: true, name: true } }
      },
      orderBy: { createdAt: "desc" }
    });

    return res.status(200).json({ success: true, tickets });
  } catch (error: any) {
    console.error("Error fetching tickets:", error);
    return res.status(500).json({ error: "Failed to fetch tickets", details: error.message });
  }
});

// POST: Client submits a new support ticket
router.post("/tickets", async (req: Request, res: Response) => {
  try {
    const orgId = getOrgId(req);
    const { subject, category, priority, description, clientName, clientEmail, userId } = req.body;

    if (!orgId) {
      return res.status(400).json({ error: "Organization ID required" });
    }

    if (!subject || !description) {
      return res.status(400).json({ error: "Subject and description are required" });
    }

    const ticket = await prisma.supportTicket.create({
      data: {
        organizationId: orgId,
        userId: userId || null,
        clientName: clientName || "Client User",
        clientEmail: clientEmail || "support@client.com",
        subject: subject.trim(),
        category: category || "TECHNICAL",
        priority: priority || "MEDIUM",
        status: "OPEN",
        description: description.trim()
      },
      include: {
        organization: { select: { id: true, name: true } }
      }
    });

    return res.status(201).json({ success: true, ticket });
  } catch (error: any) {
    console.error("Error creating ticket:", error);
    return res.status(500).json({ error: "Failed to create support ticket", details: error.message });
  }
});

// PUT / POST: Super Admin / Client updates or replies to a ticket
router.post("/tickets/:id/reply", async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { adminReply, status, adminRepliedBy } = req.body;

    const existing = await prisma.supportTicket.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: "Support ticket not found" });
    }

    const updated = await prisma.supportTicket.update({
      where: { id },
      data: {
        ...(adminReply && {
          adminReply,
          adminRepliedAt: new Date(),
          adminRepliedBy: adminRepliedBy || "Super Admin"
        }),
        ...(status && { status })
      },
      include: {
        organization: { select: { id: true, name: true } }
      }
    });

    return res.status(200).json({ success: true, ticket: updated });
  } catch (error: any) {
    console.error("Error replying to ticket:", error);
    return res.status(500).json({ error: "Failed to reply to ticket", details: error.message });
  }
});

// PUT: Change ticket status (OPEN, IN_PROGRESS, RESOLVED, CLOSED)
router.put("/tickets/:id/status", async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { status } = req.body;

    if (!["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].includes(status)) {
      return res.status(400).json({ error: "Invalid status value" });
    }

    const updated = await prisma.supportTicket.update({
      where: { id },
      data: { status },
      include: {
        organization: { select: { id: true, name: true } }
      }
    });

    return res.status(200).json({ success: true, ticket: updated });
  } catch (error: any) {
    console.error("Error updating ticket status:", error);
    return res.status(500).json({ error: "Failed to update ticket status", details: error.message });
  }
});

export default router;
