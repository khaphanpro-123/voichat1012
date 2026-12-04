import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/authOptions"
import getClientPromise, { getAppDbName } from "@/lib/mongodb"
import apiCache from "@/lib/api-cache"
import { rateLimit } from "@/lib/rate-limit"
import { hasActivePreviewAccount } from "@/lib/previewAccountGuard"

// Save vocabulary item
export async function POST(request: NextRequest) {
  try {
    // Get user session
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json(
        { error: "Unauthorized - Please login", reason: "no_session_cookie" },
        { status: 401 }
      )
    }

    const userId = (session.user as any).id
    if (!userId) {
      return NextResponse.json(
        { error: "User ID not found in session", reason: "session_missing_id", debug: { email: (session.user as any).email } },
        { status: 401 }
      )
    }

    if (!(await hasActivePreviewAccount(userId))) return NextResponse.json({ error: "Account no longer active" }, { status: 401 })

    // Rate limit: 200 saves per minute per user.
    // Batched document uploads can sync 50-100 words in one flush; 60/min
    // rejected legitimate batch uploads. 200/min is generous enough that a
    // single doc upload never trips it while still catching runaway loops.
    const { allowed } = rateLimit(`vocab-post:${userId}`, 200, 60_000)
    if (!allowed) {
      return NextResponse.json(
        { error: "Quá nhiều yêu cầu, vui lòng thử lại sau", reason: "rate_limited", retryAfterSec: 60 },
        { status: 429 }
      )
    }

    const body = await request.json()
    const { 
      word, 
      meaning, 
      example, 
      pronunciation,
      ipa,
      synonyms,
      level,
      source,
      partOfSpeech,
      type
    } = body

    if (!word) {
      return NextResponse.json(
        { error: "Missing word field" },
        { status: 400 }
      )
    }

    const appDbName = getAppDbName()
    const client = await getClientPromise()
    const db = client.db(appDbName)
    const collection = db.collection("vocabulary")

    // Check if word already exists FOR THIS USER
    const existing = await collection.findOne({ 
      word,
      userId  // IMPORTANT: Check by userId
    })
    
    if (existing) {
      // Update existing word
      // Ensure partOfSpeech and type are synced
      const finalPartOfSpeech = partOfSpeech || type || existing.partOfSpeech || existing.type || "other"
      await collection.updateOne(
        { word, userId },
        { 
          $set: {
            meaning: meaning || existing.meaning,
            example: example || existing.example,
            pronunciation: pronunciation || existing.pronunciation,
            ipa: ipa || pronunciation || existing.ipa,
            synonyms: synonyms || existing.synonyms,
            level: level || existing.level,
            source: source || existing.source,
            partOfSpeech: finalPartOfSpeech,
            type: finalPartOfSpeech,  // Keep both fields synced
            updated_at: new Date()
          }
        }
      )
      
      apiCache.invalidate(`vocab:${appDbName}:${userId}:`)
      apiCache.invalidate(`progress:${appDbName}:${userId}`)
      return NextResponse.json({
        success: true,
        message: "Vocabulary updated",
        word,
        userId
      })
    }

    // Insert new word WITH userId
    // Ensure partOfSpeech and type are synced
    const finalPartOfSpeech = partOfSpeech || type || "other"
    const result = await collection.insertOne({
      userId,  // IMPORTANT: Save with userId
      word,
      meaning: meaning || "",
      example: example || "",
      pronunciation: pronunciation || "",
      ipa: ipa || pronunciation || "",
      synonyms: synonyms || [],
      level: level || "intermediate",
      source: source || "document",
      partOfSpeech: finalPartOfSpeech,
      type: finalPartOfSpeech,  // Keep both fields synced
      created_at: new Date(),
    })

    apiCache.invalidate(`vocab:${appDbName}:${userId}:`)
    apiCache.invalidate(`progress:${appDbName}:${userId}`)
    return NextResponse.json({
      success: true,
      message: "Vocabulary saved",
      id: result.insertedId,
      word,
      userId
    })
  } catch (error: any) {
    console.error("Vocabulary save error:", error)
    return NextResponse.json(
      { error: error.message || "Failed to save vocabulary" },
      { status: 500 }
    )
  }
}

// Get vocabulary items
export async function GET(request: NextRequest) {
  try {
    // Get user session
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json(
        { error: "Unauthorized - Please login" },
        { status: 401 }
      )
    }

    const userId = (session.user as any).id
    if (!userId) {
      return NextResponse.json(
        { error: "User ID not found in session" },
        { status: 401 }
      )
    }

    if (!(await hasActivePreviewAccount(userId))) return NextResponse.json({ error: "Account no longer active" }, { status: 401 })

    const { searchParams } = new URL(request.url)
    const limit = parseInt(searchParams.get("limit") || "100")
    const level = searchParams.get("level")
    const source = searchParams.get("source")

    // Cache key per user+params — 30s TTL
    const appDbName = getAppDbName()
    const cacheKey = `vocab:${appDbName}:${userId}:${limit}:${level || ""}:${source || ""}`
    const cached = apiCache.get(cacheKey) as any[] | null
    if (cached) return NextResponse.json(cached)

    const client = await getClientPromise()
    const db = client.db(appDbName)
    const collection = db.collection("vocabulary")

    const query: any = { userId }
    if (level) query.level = level
    if (source) query.source = source
    
    const vocabulary = await collection
      .find(query)
      .sort({ created_at: -1 })
      .limit(limit)
      .toArray()

    apiCache.set(cacheKey, vocabulary, 30_000)
    return NextResponse.json(vocabulary)
  } catch (error: any) {
    console.error("Vocabulary fetch error:", error)
    return NextResponse.json(
      { error: error.message || "Failed to fetch vocabulary" },
      { status: 500 }
    )
  }
}

// Delete vocabulary item
export async function DELETE(request: NextRequest) {
  try {
    // Get user session
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json(
        { error: "Unauthorized - Please login" },
        { status: 401 }
      )
    }

    const userId = (session.user as any).id
    if (!userId) {
      return NextResponse.json(
        { error: "User ID not found in session" },
        { status: 401 }
      )
    }

    if (!(await hasActivePreviewAccount(userId))) return NextResponse.json({ error: "Account no longer active" }, { status: 401 })

    const { searchParams } = new URL(request.url)
    const wordId = searchParams.get("id")

    if (!wordId) {
      return NextResponse.json(
        { error: "Missing word ID" },
        { status: 400 }
      )
    }

    const appDbName = getAppDbName()
    const client = await getClientPromise()
    const db = client.db(appDbName)
    const collection = db.collection("vocabulary")

    const { ObjectId } = require("mongodb")
    
    // Delete only if belongs to this user
    const result = await collection.deleteOne({ 
      _id: new ObjectId(wordId),
      userId  // IMPORTANT: Only delete own vocabulary
    })

    if (result.deletedCount === 0) {
      return NextResponse.json(
        { error: "Word not found or unauthorized" },
        { status: 404 }
      )
    }

    apiCache.invalidate(`vocab:${appDbName}:${userId}:`)
    apiCache.invalidate(`progress:${appDbName}:${userId}`)

    return NextResponse.json({
      success: true,
      message: "Word deleted successfully"
    })
  } catch (error: any) {
    console.error("Vocabulary delete error:", error)
    return NextResponse.json(
      { error: error.message || "Failed to delete vocabulary" },
      { status: 500 }
    )
  }
}
