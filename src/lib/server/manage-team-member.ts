import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"
import { getSupabaseAdmin } from "@/lib/supabase-admin"

// ─── Update Team Member ──────────────────────────────────────────────────────

const updateMemberInput = z.object({
    memberId: z.string().uuid(),
    fullName: z.string().min(1),
    email: z.string().email(),
    role: z.enum(["director", "coordinator", "catechist", "readonly"]),
})

export const updateTeamMember = createServerFn({ method: "POST" })
    .inputValidator(updateMemberInput)
    .handler(async ({ data }) => {
        const { memberId, fullName, email, role } = data

        // TODO: When real auth is added, validate the caller's session here
        // and confirm they have the "users:manage" permission server-side.

        const { error: profileError } = await getSupabaseAdmin()
            .from("profiles")
            .update({ role, full_name: fullName, email })
            .eq("id", memberId)

        if (profileError) {
            throw new Error(profileError.message)
        }

        const { error: authError } =
            await getSupabaseAdmin().auth.admin.updateUserById(memberId, {
                email,
            })

        if (authError) {
            throw new Error(authError.message)
        }

        return { success: true, memberId, fullName, email, role }
    })

// ─── Remove Member ───────────────────────────────────────────────────────────

const removeMemberInput = z.object({
    memberId: z.string().uuid(),
})

export const removeTeamMember = createServerFn({ method: "POST" })
    .inputValidator(removeMemberInput)
    .handler(async ({ data }) => {
        const { memberId } = data

        // TODO: When real auth is added, validate the caller's session here
        // and confirm they have the "users:manage" permission server-side.

        const { error: profileError } = await getSupabaseAdmin()
            .from("profiles")
            .delete()
            .eq("id", memberId)

        if (profileError) {
            throw new Error(profileError.message)
        }

        // Auth user may not exist (e.g. mock/dev users) — don't fail the whole operation
        const { error: authError } =
            await getSupabaseAdmin().auth.admin.deleteUser(memberId)

        if (authError) {
            console.warn(
                `Could not delete auth user ${memberId}:`,
                authError.message,
            )
        }

        return { success: true, memberId }
    })
