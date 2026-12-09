package com.interviewpad;

import java.util.Set;

/** Languages supported for rooms and questions. JS/Python run in the browser; Java/C++ run in the Vercel runner. */
public final class Languages {
    public static final Set<String> SUPPORTED = Set.of("javascript", "python", "java", "cpp");

    private Languages() {}
}
