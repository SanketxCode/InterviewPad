package com.interviewpad;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

@Component
public class QuestionSeeder implements ApplicationRunner {
    private final QuestionRepository repo;

    public QuestionSeeder(QuestionRepository repo) { this.repo = repo; }

    @Override
    public void run(ApplicationArguments args) {
        seed(new Question("two-sum", "Two Sum", "Easy", "javascript",
            "Given an array of integers `nums` and an integer `target`, return the indices of the two numbers that add up to `target`. Assume exactly one solution exists and you may not use the same element twice.\n\nExample: nums = [2,7,11,15], target = 9 -> [0,1]",
            "function twoSum(nums, target) {\n  // your code here\n}\n\nconsole.log(twoSum([2, 7, 11, 15], 9)); // [0, 1]\n"));
        seed(new Question("valid-parentheses", "Valid Parentheses", "Easy", "python",
            "Given a string containing only the characters ()[]{}, determine whether the input string is valid. Brackets must close in the correct order and every open bracket must be closed.\n\nExample: \"()[]{}\" -> True, \"(]\" -> False",
            "def is_valid(s: str) -> bool:\n    # your code here\n    pass\n\n\nprint(is_valid(\"()[]{}\"))  # True\nprint(is_valid(\"(]\"))      # False\n"));
        seed(new Question("reverse-linked-list", "Reverse Linked List", "Easy", "javascript",
            "Given the head of a singly linked list, reverse the list and return the new head.\n\nExample: 1 -> 2 -> 3 -> null becomes 3 -> 2 -> 1 -> null",
            "class ListNode {\n  constructor(val, next = null) {\n    this.val = val;\n    this.next = next;\n  }\n}\n\nfunction reverseList(head) {\n  // your code here\n}\n\nconst list = new ListNode(1, new ListNode(2, new ListNode(3)));\nconsole.log(reverseList(list));\n"));
        seed(new Question("lru-cache", "LRU Cache", "Medium", "python",
            "Design a data structure for a Least Recently Used cache with `get(key)` and `put(key, value)`, both in O(1) average time. When capacity is exceeded, evict the least recently used key. `get` returns -1 for a missing key.",
            "class LRUCache:\n    def __init__(self, capacity: int):\n        # your code here\n        pass\n\n    def get(self, key: int) -> int:\n        pass\n\n    def put(self, key: int, value: int) -> None:\n        pass\n\n\ncache = LRUCache(2)\ncache.put(1, 1)\ncache.put(2, 2)\nprint(cache.get(1))  # 1\ncache.put(3, 3)\nprint(cache.get(2))  # -1\n"));
        seed(new Question("fizzbuzz", "FizzBuzz", "Easy", "javascript",
            "Print the numbers from 1 to n. For multiples of 3 print \"Fizz\", for multiples of 5 print \"Buzz\", and for multiples of both print \"FizzBuzz\".",
            "function fizzBuzz(n) {\n  // your code here\n}\n\nfizzBuzz(15);\n"));
        seed(new Question("palindrome", "Valid Palindrome", "Easy", "python",
            "Given a string, determine whether it is a palindrome considering only alphanumeric characters and ignoring case.\n\nExample: \"A man, a plan, a canal: Panama\" -> True",
            "def is_palindrome(s: str) -> bool:\n    # your code here\n    pass\n\n\nprint(is_palindrome(\"A man, a plan, a canal: Panama\"))  # True\nprint(is_palindrome(\"race a car\"))  # False\n"));
    }

    private void seed(Question q) {
        if (!repo.existsById(q.getId())) repo.save(q);
    }
}
