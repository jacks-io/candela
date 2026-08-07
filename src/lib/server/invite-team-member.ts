import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"
import { getSupabaseAdmin } from "@/lib/supabase-admin"

const inviteInput = z.object({
    fullName: z.string().min(1),
    email: z.string().email(),
    role: z.enum(["coordinator", "catechist", "readonly"]),
    parishId: z.string().uuid(),
    invitedByName: z.string(),
})

export const inviteTeamMember = createServerFn({ method: "POST" })
    .inputValidator(inviteInput)
    .handler(async ({ data }) => {
        const { fullName, email, role, parishId, invitedByName } = data

        // TODO: When real auth is added, validate the caller's session here
        // and confirm they have the "users:manage" permission server-side.

        const { data: invited, error: inviteError } =
            await getSupabaseAdmin().auth.admin.inviteUserByEmail(email, {
                data: { role, parish_id: parishId, invited_by: invitedByName },
                redirectTo: `${process.env.SITE_URL || "http://localhost:3000"}/auth/callback`,
            })

        if (inviteError) {
            throw new Error(inviteError.message)
        }

        const userId = invited.user.id

        // Upsert a profiles row so the user shows up immediately in the team list
        const { error: profileError } = await getSupabaseAdmin()
            .from("profiles")
            .upsert(
                {
                    id: userId,
                    email,
                    full_name: fullName,
                    role,
                    parish_id: parishId,
                },
                { onConflict: "id" },
            )

        if (profileError) {
            throw new Error(profileError.message)
        }

        return { success: true, email, role }
    })
