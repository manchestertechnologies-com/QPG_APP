import { useContext, useEffect, useState } from 'react';
import api from '../api';
import { AuthContext } from '../context/AuthContext';

let cache = null; // { userId, value }: the answer for the signed-in teacher, so the second screen opens at once

/**
 * The one subject the signed-in teacher's papers are limited to.
 * own: null = no limit (administrator, all-subject access, or the plan could not be read; the server still checks),
 *      ''   = a teacher who has not chosen a subject yet,
 *      'Physics' etc. = that subject only.
 * unlimited: a teacher with all-subject access (trial account): they pick one subject for each paper.
 */
export function useMySubject() {
    const { user } = useContext(AuthContext);
    const teacher = user?.role === 'teacher';
    const cached = teacher && cache && cache.userId === user.id ? cache.value : null;
    const [state, setState] = useState(cached || { ready: !teacher, own: null, unlimited: false });
    useEffect(() => {
        if (!teacher) return undefined;
        let live = true;
        api.get('/api/account/plan')
            .then(r => {
                const value = { ready: true, own: r.data.unlimited ? null : (r.data.accountSubject || ''), unlimited: Boolean(r.data.unlimited) };
                cache = { userId: user.id, value };
                if (live) setState(value);
            })
            .catch(() => { if (live) setState({ ready: true, own: null, unlimited: false }); });
        return () => { live = false; };
    }, [teacher, user?.id]);
    return teacher ? state : { ready: true, own: null, unlimited: false };
}

/** Forget the cached subject (after the subject changes). */
export function forgetMySubject() { cache = null; }
