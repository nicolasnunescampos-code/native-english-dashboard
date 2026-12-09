import { createClient } from 'jsr:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    )

    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing Authorization header' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      )
    }

    const token = authHeader.replace('Bearer ', '')
    const { data: { user: callingUser }, error: userError } = await supabaseClient.auth.getUser(token)

    if (userError || !callingUser) {
      return new Response(
        JSON.stringify({ error: 'Invalid or expired token' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      )
    }

    const { classId } = await req.json()
    if (!classId) {
      return new Response(
        JSON.stringify({ error: 'classId is required' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      )
    }

    // Fetch the class record
    const { data: cls, error: classErr } = await supabaseClient
      .from('classes')
      .select('id, student_name, date, time')
      .eq('id', classId)
      .maybeSingle()

    if (classErr) throw classErr
    if (!cls) {
      return new Response(
        JSON.stringify({ error: 'Class not found' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 404 }
      )
    }

    // Look up student profile for calling user
    let studentRecord: { id: string; student_name: string } | null = null
    if (callingUser.email) {
      const { data: byEmail } = await supabaseClient
        .from('students')
        .select('id, student_name')
        .eq('email', callingUser.email)
        .maybeSingle()
      studentRecord = byEmail
    }
    if (!studentRecord) {
      const { data: byId } = await supabaseClient
        .from('students')
        .select('id, student_name')
        .eq('id', callingUser.id)
        .maybeSingle()
      studentRecord = byId
    }

    // Verify ownership via class_assignments or student_name
    const candidateStudentIds = Array.from(
      new Set([callingUser.id, studentRecord?.id].filter(Boolean) as string[])
    )

    let isOwner = false
    if (candidateStudentIds.length > 0) {
      const { data: assignments } = await supabaseClient
        .from('class_assignments')
        .select('id')
        .eq('class_id', classId)
        .in('student_id', candidateStudentIds)

      if (assignments && assignments.length > 0) {
        isOwner = true
      }
    }

    if (!isOwner && studentRecord?.student_name && cls.student_name) {
      const normalizedStudent = studentRecord.student_name.trim().toLowerCase()
      const normalizedClassStudent = cls.student_name.trim().toLowerCase()
      if (normalizedClassStudent.includes(normalizedStudent)) {
        isOwner = true
      }
    }

    if (!isOwner) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized: You are not assigned to this class' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 403 }
      )
    }

    // 1. Delete associated class_assignments
    await supabaseClient.from('class_assignments').delete().eq('class_id', classId)

    // 2. Delete the class from classes table
    const { error: deleteErr } = await supabaseClient
      .from('classes')
      .delete()
      .eq('id', classId)

    if (deleteErr) {
      // Fallback if another table has a foreign key constraint to classes.id
      console.warn('Direct delete failed, marking class cancelled:', deleteErr)
      const { error: updateErr } = await supabaseClient
        .from('classes')
        .update({
          status: 'cancelled',
          student_name: '',
          notes: `Rescheduled by student ${studentRecord?.student_name || callingUser.email}. [Cancelled]`,
        })
        .eq('id', classId)

      if (updateErr) throw updateErr
    }

    return new Response(
      JSON.stringify({ success: true, deleted: !deleteErr }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    )
  } catch (error: any) {
    console.error('Error in reschedule-class:', error)
    return new Response(
      JSON.stringify({ error: error.message || 'Internal server error' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
    )
  }
})
