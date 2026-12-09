import type { Language } from '../api/client'

export const STARTER_TEMPLATES: Record<Language, string> = {
  javascript: 'function main() {\n  console.log("Hello, world!");\n}\n\nmain();\n',
  python: 'def main():\n    print("Hello, world!")\n\n\nmain()\n',
  java: 'public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello, world!");\n    }\n}\n',
  cpp: '#include <iostream>\n\nint main() {\n    std::cout << "Hello, world!" << std::endl;\n    return 0;\n}\n',
}
