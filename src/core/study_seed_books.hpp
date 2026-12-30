#pragma once

#include "ds_seed_ch7_ch10.hpp"
#include "ds_seed_ch11_ch13.hpp"
#include "study_manager.hpp"
#include "study_seed_408_cn.hpp"
#include "study_seed_408_co.hpp"
#include "study_seed_408_os.hpp"

#include <map>
#include <set>
#include <string>
#include <vector>

namespace omni {
namespace study_seed {

inline void seed_all(std::vector<StudyBook>& books,
                     std::vector<StudyChapter>& chapters,
                     std::vector<StudyProblem>& problems) {
    // =========================================================================
    // Book 1: 408 数据结构高频真题与核心算法精选 (18 Problems: full / func / choice / short)
    // =========================================================================
    books.push_back({
        "book_408_ds",
        "408 数据结构高频真题与核心算法精选",
        "408 数据结构",
        "",
        "覆盖线性表、栈队列、树与二叉树、图论、查找散列与排序六大核心章节，包含完整编程题、408 核心函数补全题、单选真题与算法分析大题。",
        "2026-12-28",
        true,
        ""
    });

    chapters.push_back({
        "ch_408_1", "book_408_ds", 1, "第 1 章｜线性表与单链表", 1, 48,
        R"MD(## 核心对比：顺序表 vs 链表

| 操作 | 顺序表（数组） | 单链表 | 静态链表 |
| --- | --- | --- | --- |
| 按位随机存取 | **O(1)** | O(n) | O(n) |
| 表头插入/删除 | O(n) | **O(1)** | O(1) |
| 存储密度 | 高（100%） | 较低（含指针域） | 较低 |
| 扩容成本 | 需重新分配搬移 | 动态申请结点 | 容量固定 |

## 408 高频代码题型
- **三指针原地逆置**（`pre / cur / nxt`）：务必先保存 `nxt = cur->next` 再修改 `cur->next = pre`。
- **快慢指针**：找中点、判环与入口、**倒数第 k 个结点**（`fast` 先走 k 步再同步移动）。
- **摩尔投票法**：时间 `O(n)`、空间 `O(1)` 寻找出现次数 `> n/2` 的主元素（须二趟验证候选者真实频次）。)MD"
    });
    chapters.push_back({
        "ch_408_2", "book_408_ds", 2, "第 2 章｜栈、队列与数组", 49, 96,
        R"MD(## 1. 栈与队列核心性质
- **合法出栈序列数（卡特兰数）**：$n$ 个元素依次进栈，合法出栈序列种数为 $C_n = \frac{1}{n+1}\binom{2n}{n}$。
- **循环队列（容量 $M$，牺牲 1 单元区分空满）**：
  - 队空：`front == rear`；队满：`(rear + 1) % M == front`。
  - 元素个数：`(rear - front + M) % M`。
- **栈的经典应用**：括号匹配（扫描完须检查栈空）、中缀转后缀与后缀表达式求值（**先弹出右操作数 `b`，再弹出左操作数 `a`**）。

## 2. 特殊矩阵压缩存储
- **对称矩阵**（$n \times n$ 下三角按行存储）：一维数组大小 $n(n+1)/2$；注意审题下标从 `0` 还是 `1` 开始！
- **三对角矩阵**：总元素 $3n - 2$，压缩偏移公式按前 `i-1` 行各 3 个再减首行少 1 推导。)MD"
    });
    chapters.push_back({
        "ch_408_3", "book_408_ds", 3, "第 3 章｜树与二叉树", 97, 168,
        R"MD(## 1. 二叉树高频性质
- 任意二叉树：$n_0 = n_2 + 1$（叶子数 = 度为 2 的结点数 + 1）。
- 完全二叉树（编号 `1..n`）：结点 `i` 的双亲为 `⌊i/2⌋`，左孩子 `2i`，右孩子 `2i+1`；最后一个非叶结点为 **`⌊n/2⌋`**。
- **唯一确定二叉树**：必须包含**中序遍历**（`先序+中序`、`后序+中序` 或 `层序+中序`）；**先序 + 后序不能唯一确定**。

## 2. 线索二叉树、并查集与哈夫曼树
- **线索二叉树**：含 $n$ 个结点共有 $n + 1$ 个空链域，恰好用于存放前驱/后继线索。
- **哈夫曼树（最优二叉树）**：只含度为 0 和 2 的结点，共 $2n - 1$ 个结点；**WPL = 所有非叶结点的权值之和**（可用小根堆每次合并最小两个权值求解）。
- **树/森林 ↔ 二叉树**：左孩子右兄弟表示法；森林先序 = 二叉树先序，森林后序 = 二叉树**中序**。)MD"
    });
    chapters.push_back({
        "ch_408_4", "book_408_ds", 4, "第 4 章｜图论基础与最短路径", 169, 232,
        R"MD(## 1. 存储结构与遍历
- **邻接矩阵**：空间 $O(V^2)$，适合稠密图；无向图矩阵对称。
- **邻接表**：空间 $O(V + E)$，适合稀疏图；有向图出度易求、入度需遍历全表或建逆邻接表。
- **BFS** 可求**无权图**单源最短路；**DFS** 适合拓扑排序、判环与连通性。

## 2. 最短路、MST 与 DAG 核心对比

| 算法 | 用途 | 时间复杂度 | 核心约束 |
| --- | --- | --- | --- |
| Prim | 最小生成树 MST | $O(V^2)$（稠密优） | 连通无向网 |
| Kruskal | 最小生成树 MST | $O(E \log E)$（稀疏优） | 并查集判环 |
| Dijkstra | 单源最短路 | $O((V+E)\log V)$ | **不允许负权边** |
| Floyd | 全源最短路 | $O(V^3)$ | 可含负权、不可含负权环 |

- **拓扑排序唯一性**：每一步 Kahn 算法队列中入度为 0 的顶点**始终恰好只有 1 个**（不能仅靠首尾唯一判定）。
- **关键路径（AOE 网）**：最短完成工期 = 源点到汇点的**最长路径长度**；关键活动满足 $e(k) == l(k)$，且缩短关键活动未必一定缩短总工期（存在多条关键路径时）。)MD"
    });
    chapters.push_back({
        "ch_408_5", "book_408_ds", 5, "第 5 章｜查找与散列表", 233, 286,
        R"MD(## 1. 折半查找与平衡树
- **折半查找**：判定树是一棵平衡二叉排序树，查找长度 $\le \lfloor \log_2 n \rfloor + 1$；注意求首个/最后目标位置的闭区间或左闭右开边界统一。
- **AVL 树**：任意结点平衡因子 `|BF| ≤ 1`；插入失衡有 **LL / RR / LR / RL** 四种旋转。高度为 $h$ 的最少结点数递推：$N(h) = N(h-1) + N(h-2) + 1$（$N(1)=1, N(2)=2$）。
- **B 树 vs B+ 树**：B+ 树**非叶结点仅存索引键**（扇出更高、树更矮）、所有叶结点按序链成链表（范围查询极快）。

## 2. 散列表与 ASL 计算
- **装填因子** $\alpha = \text{元素数} / \text{表长}$，$\alpha$ 越大冲突越频繁。
- **冲突处理**：开放定址法（线性探测易产生**聚集/堆积**现象、二次探测、双散列）vs 拉链法（平均查找长度更优、删除简单）。
- **注意**：计算 `ASL失败` 时分母是**散列函数取模后的地址数 $p$**（不是总表长 $m$！）。)MD"
    });
    chapters.push_back({
        "ch_408_6", "book_408_ds", 6, "第 6 章｜内部排序与堆", 287, 340,
        R"MD(## 八大内部排序核心速查表

| 排序算法 | 平均时间 | 最坏时间 | 空间 | 稳定性 | 特征 |
| --- | --- | --- | --- | --- | --- |
| 直接插入 | $O(n^2)$ | $O(n^2)$ | $O(1)$ | 稳定 | 基本有序时接近 $O(n)$ |
| 希尔排序 | $O(n^{1.3})$ | $O(n^2)$ | $O(1)$ | 不稳定 | 分组插入 |
| 冒泡排序 | $O(n^2)$ | $O(n^2)$ | $O(1)$ | 稳定 | 每趟确定 1 个最终位置 |
| 简单选择 | $O(n^2)$ | $O(n^2)$ | $O(1)$ | 不稳定 | 比较次数与初态无关 |
| 快速排序 | **$O(n\log n)$** | $O(n^2)$ | $O(\log n)$ | 不稳定 | **有序时最坏**；内部平均最快 |
| 堆排序 | $O(n\log n)$ | $O(n\log n)$ | $O(1)$ | 不稳定 | **自底向上建堆仅 O(n)** |
| 二路归并 | $O(n\log n)$ | $O(n\log n)$ | $O(n)$ | 稳定 | 外部排序核心 |
| 基数排序 | $O(d(n+r))$ | $O(d(n+r))$ | $O(r)$ | 稳定 | 非比较排序 |

- **口诀（不稳定排序）**：**快（快排）、些（希尔）、选（选择）、堆（堆排）**——简称“快些选堆”。)MD"
    });

    // --- Chapter 1 ---
    problems.push_back({
        "p_408_101", "book_408_ds", "ch_408_1", 1, "DS-101", "单链表原地逆置（核心函数）",
        "coding_func", 2, R"(["链表","三指针","原地逆置"])",
        "给定一个带头结点的单链表 `head`，请编写核心函数 `ListNode* reverseList(ListNode* head)`，在不申请额外结点空间的前提下原地反转链表数据结点，返回**反转后的首元结点指针**（不含原头结点，空链表返回 `nullptr`）。",
        "测试驱动已自动构建带头结点单链表（头结点 `data = 0`，不参与输出）。",
        "返回反转后数据链表的首元结点指针。",
        "结点数 0 ≤ n ≤ 10000，要求时间复杂度 O(n)，空间复杂度 O(1)。",
        "5\n1 2 3 4 5", "5 4 3 2 1",
        R"(["思考三个指针分别负责什么：前驱 pre、当前 cur、暂存后继 nxt。","每轮修改 cur->next = pre 之前，务必先用 nxt = cur->next 保住后面尚未处理的链。","由于传入的是带头结点链表，初始化应从 cur = head->next 开始，pre = nullptr，循环结束返回 pre。"])",
        R"CPP(// 结构体定义已由评测驱动提供：
// struct ListNode { int val; ListNode* next; ListNode(int x): val(x), next(nullptr) {} };

ListNode* reverseList(ListNode* head) {
    // TODO: 请实现带头结点单链表的原地逆置，返回新首元结点
    return head ? head->next : nullptr;
})CPP",
        R"CPP(#include <iostream>
using namespace std;
struct ListNode {
    int val;
    ListNode* next;
    explicit ListNode(int x) : val(x), next(nullptr) {}
};)CPP",
        R"CPP(int main() {
    int n;
    if (!(cin >> n)) return 0;
    ListNode dummy(0);
    ListNode* tail = &dummy;
    for (int i = 0; i < n; ++i) {
        int x; cin >> x;
        tail->next = new ListNode(x);
        tail = tail->next;
    }
    ListNode* res = reverseList(&dummy);
    bool first = true;
    while (res) {
        if (!first) cout << ' ';
        cout << res->val;
        first = false;
        res = res->next;
    }
    cout << '\n';
    return 0;
})CPP",
        R"CPP(ListNode* reverseList(ListNode* head) {
    if (!head) return nullptr;
    ListNode* pre = nullptr;
    ListNode* cur = head->next;
    while (cur) {
        ListNode* nxt = cur->next;
        cur->next = pre;
        pre = cur;
        cur = nxt;
    }
    return pre;
})CPP",
        "使用经典的**三指针迭代法**：`pre` 指向已完成逆置部分的表头，`cur` 指向当前待拆下的结点，`nxt` 备份 `cur->next` 防止断链。每轮将 `cur->next` 指向 `pre`，再整体前移一格。时间复杂度 **O(n)**，额外空间 **O(1)**。",
        "[]", "", "[]",
        R"JSON([{"label":"常规5结点","input":"5\n1 2 3 4 5","expected":"5 4 3 2 1"},{"label":"单结点","input":"1\n42","expected":"42"},{"label":"空链表","input":"0\n","expected":""},{"label":"含负数与重复","input":"4\n-3 7 7 2","expected":"2 7 7 -3"}])JSON",
        18, true
    });

    problems.push_back({
        "p_408_102", "book_408_ds", "ch_408_1", 2, "DS-102", "查找单链表倒数第 k 个结点",
        "coding_func", 2, R"(["链表","快慢指针","双指针"])",
        "给定带头结点的单链表 `head` 与正整数 `k`，请实现函数 `int findKthFromEnd(ListNode* head, int k)`：若链表存在倒数第 `k` 个数据结点，返回其 `val` 值；若 `k <= 0` 或超过表长，返回 `-1`。",
        "评测驱动自动建表并传入 `head`（头结点）与 `k`。",
        "返回一个整数（找到的值或 `-1`）。",
        "0 ≤ n ≤ 10000，要求**仅遍历链表一趟**，时间 O(n)，空间 O(1)。",
        "5 2\n10 20 30 40 50", "40",
        R"(["不能先统计长度再走第二趟，尝试维护两个间距恒为 k 的指针。","先让 fast 指针从 head->next 出发向前走 k 步；如果途中提前变成 nullptr，说明表长不足 k。","再让 fast 和 slow 同时一步一步后移，当 fast 走到 nullptr 时，slow 恰好停在倒数第 k 个结点。"])",
        R"CPP(// struct ListNode { int val; ListNode* next; };

int findKthFromEnd(ListNode* head, int k) {
    // TODO: 一趟遍历查找倒数第 k 个结点的值，不存在则返回 -1
    return -1;
})CPP",
        R"CPP(#include <iostream>
using namespace std;
struct ListNode {
    int val;
    ListNode* next;
    explicit ListNode(int x) : val(x), next(nullptr) {}
};)CPP",
        R"CPP(int main() {
    int n, k;
    if (!(cin >> n >> k)) return 0;
    ListNode dummy(0);
    ListNode* tail = &dummy;
    for (int i = 0; i < n; ++i) {
        int x; cin >> x;
        tail->next = new ListNode(x);
        tail = tail->next;
    }
    cout << findKthFromEnd(&dummy, k) << '\n';
    return 0;
})CPP",
        R"CPP(int findKthFromEnd(ListNode* head, int k) {
    if (!head || k <= 0) return -1;
    ListNode* fast = head->next;
    ListNode* slow = head->next;
    for (int i = 0; i < k; ++i) {
        if (!fast) return -1;
        fast = fast->next;
    }
    while (fast) {
        fast = fast->next;
        slow = slow->next;
    }
    return slow ? slow->val : -1;
})CPP",
        "双指针保持恒定间隔 `k` 步：先移动 `fast` 指针 `k` 次检验合法性，随后 `fast`、`slow` 同步后移直至 `fast == nullptr`。常见易错点是忘记处理 `k <= 0` 或 `k == n` 的边界。",
        "[]", "", "[]",
        R"JSON([{"label":"常规倒数第2","input":"5 2\n10 20 30 40 50","expected":"40"},{"label":"恰等于表长","input":"4 4\n7 8 9 10","expected":"7"},{"label":"越界k>n","input":"3 5\n1 2 3","expected":"-1"},{"label":"非法k=0","input":"3 0\n1 2 3","expected":"-1"}])JSON",
        26, false
    });

    problems.push_back({
        "p_408_103", "book_408_ds", "ch_408_1", 3, "DS-103", "顺序表主元素判定（摩尔投票）",
        "coding_func", 3, R"JSON(["数组","摩尔投票","空间O(1)"])JSON",
        "若长度为 `n` 的整数数组 `a` 中某个元素出现次数**严格大于 `n / 2`**，称该元素为主元素。请实现 `int majorityElement(const vector<int>& a)` 返回主元素；若不存在则返回 `-1`。",
        "传入 `const vector<int>& a`（元素为非负整数）。",
        "返回主元素值，不存在则返回 `-1`。",
        "1 ≤ n ≤ 100000，要求时间复杂度 O(n)，额外空间 O(1)。",
        "8\n0 5 5 3 5 7 5 5", "5",
        R"(["排序是 O(n log n)，哈希表需要 O(n) 空间；试想不同元素两两抵消会发生什么。","维护候选人 cand 和计数器 cnt：cnt==0 时更换候选人；相同加 1，不同减 1。","第一遍只筛选出唯一可能的候选人，务必再遍历一遍确认其真实频次 > n / 2！"])",
        R"CPP(// #include <vector> 已由驱动提供
int majorityElement(const vector<int>& a) {
    // TODO: 摩尔投票法 + 二次验证
    return -1;
})CPP",
        R"CPP(#include <iostream>
#include <vector>
using namespace std;)CPP",
        R"CPP(int main() {
    int n;
    if (!(cin >> n)) return 0;
    vector<int> a(n);
    for (int i = 0; i < n; ++i) cin >> a[i];
    cout << majorityElement(a) << '\n';
    return 0;
})CPP",
        R"CPP(int majorityElement(const vector<int>& a) {
    int cand = -1, cnt = 0;
    for (int x : a) {
        if (cnt == 0) {
            cand = x;
            cnt = 1;
        } else if (x == cand) {
            ++cnt;
        } else {
            --cnt;
        }
    }
    int freq = 0;
    for (int x : a) {
        if (x == cand) ++freq;
    }
    return freq > static_cast<int>(a.size()) / 2 ? cand : -1;
})CPP",
        "两阶段摩尔投票法：第一阶段通过“同加异减”抵消不同元素，若主元素存在则必然幸存；第二阶段验证 `cand` 出现次数是否**严格大于** `n/2`（防止无主元素时误报最后一个候选人）。",
        "[]", "", "[]",
        R"JSON([{"label":"存在主元素","input":"8\n0 5 5 3 5 7 5 5","expected":"5"},{"label":"恰好一半不算","input":"4\n1 2 1 2","expected":"-1"},{"label":"单元素","input":"1\n9","expected":"9"},{"label":"全不相同","input":"5\n1 2 3 4 5","expected":"-1"}])JSON",
        33, true
    });

    problems.push_back({
        "p_408_104", "book_408_ds", "ch_408_1", 4, "DS-104", "顺序表与链表存取特性辨析",
        "choice", 1, R"(["线性表","基础概念"])",
        "下列关于顺序表与单链表操作的叙述中，**正确**的是（ ）。",
        "", "", "", "", "",
        R"(["区分随机存取（下标寻址）与顺序存取（沿指针追踪）。","顺序表插入删除平均需要移动约 n/2 个元素。","带尾指针的单链表在表尾插入是 O(1)，但删除表尾仍需找前驱。"])",
        "", "", "", "",
        "顺序表支持 **O(1) 随机存取**，但在中间位置插入/删除需移动大量元素；单链表无需移动元素，但不支持按位随机存取，寻找第 `i` 个元素必须从头指针遍历，时间复杂度为 **O(n)**。",
        R"JSON([{"key":"A","text":"顺序表和单链表均支持 O(1) 时间按位序号访问元素"},{"key":"B","text":"单链表在已知待插位置前驱指针时，插入操作时间复杂度为 O(1)"},{"key":"C","text":"向有序顺序表中插入一个元素时，查找和移动的最坏时间均为 O(log n)"},{"key":"D","text":"带头结点的单链表表空条件一定是 head == NULL"}])JSON",
        "B", "[]", "[]", 12, false
    });

    // --- Chapter 2 ---
    problems.push_back({
        "p_408_201", "book_408_ds", "ch_408_2", 1, "DS-201", "括号匹配合法性检测",
        "coding_full", 2, R"(["栈","字符串","括号匹配"])",
        "输入一个仅包含 `()[]{}` 以及普通英文字母的字符串 `s`，判断其中所有括号是否合法嵌套并完全匹配。若合法输出 `YES`，否则输出 `NO`。",
        "一行不含空白符的字符串 `s`。",
        "输出 `YES` 或 `NO`。",
        "1 ≤ |s| ≤ 100000，时间 O(n)，空间 O(n)。",
        "{[a+(b*c)]-d}", "YES",
        R"(["左括号永远代表“待闭合的义务”，直接压栈。","遇到右括号时，先检查栈是否为空（防止多余右括号），再检查栈顶是否是同类左括号。","扫描结束后必须检查栈是否为空，防止左括号多余！"])",
        R"CPP(#include <iostream>
#include <stack>
#include <string>
using namespace std;

int main() {
    string s;
    if (!(cin >> s)) return 0;
    // TODO: 使用 stack<char> 检查 () [] {} 是否合法匹配
    cout << "NO\n";
    return 0;
})CPP",
        "", "",
        R"CPP(#include <iostream>
#include <stack>
#include <string>
using namespace std;

int main() {
    string s;
    if (!(cin >> s)) return 0;
    stack<char> st;
    bool ok = true;
    for (char c : s) {
        if (c == '(' || c == '[' || c == '{') {
            st.push(c);
        } else if (c == ')' || c == ']' || c == '}') {
            if (st.empty()) { ok = false; break; }
            char top = st.top();
            st.pop();
            if ((c == ')' && top != '(') ||
                (c == ']' && top != '[') ||
                (c == '}' && top != '{')) {
                ok = false; break;
            }
        }
    }
    if (!st.empty()) ok = false;
    cout << (ok ? "YES" : "NO") << '\n';
    return 0;
})CPP",
        "利用栈的“后进先出”特性匹配最近未闭合的左括号。三个常见坑点：右括号遇到空栈、交叉嵌套（如 `([)]`）、结束时栈非空（如 `(()`）。",
        "[]", "", "[]",
        R"JSON([{"label":"多层合法嵌套","input":"{[a+(b*c)]-d}","expected":"YES"},{"label":"交叉错位","input":"([)]","expected":"NO"},{"label":"右括号多余","input":"())","expected":"NO"},{"label":"左括号未闭合","input":"(([]","expected":"NO"}])JSON",
        62, false
    });

    problems.push_back({
        "p_408_202", "book_408_ds", "ch_408_2", 2, "DS-202", "循环队列判空与判满",
        "choice", 1, R"(["队列","取模运算"])",
        "循环队列存储在数组 `A[0..M-1]` 中，采用**牺牲一个存储单元**区分队空和队满，且 `front` 指向队头元素、`rear` 指向队尾元素的下一个位置。则队列**元素个数**为（ ）。",
        "", "", "", "", "",
        R"(["当 rear >= front 时个数是 rear - front。","当 rear < front（发生了环绕）时个数是 rear - front + M。","用取模合并两种情况即可得到统一公式。"])",
        "", "", "", "",
        "统一公式为 **`(rear - front + M) % M`**。队空条件为 `front == rear`，队满条件为 `(rear + 1) % M == front`，最多容纳 `M - 1` 个元素。",
        R"JSON([{"key":"A","text":"(rear - front) % M"},{"key":"B","text":"(rear - front + M) % M"},{"key":"C","text":"(front - rear + M) % M"},{"key":"D","text":"(rear + 1) % M - front"}])JSON",
        "B", "[]", "[]", 74, false
    });

    problems.push_back({
        "p_408_203", "book_408_ds", "ch_408_2", 3, "DS-203", "后缀表达式求值",
        "coding_full", 2, R"(["栈","表达式求值"])",
        "输入一个逆波兰（后缀）表达式，操作数与运算符（`+` `-` `*` `/`）之间以空格分隔，运算数均在 `int` 范围内，除法向零截断，输出最终计算结果。",
        "一行空格分隔的后缀表达式 tokens（以 EOF 结束）。",
        "输出一个整数结果。",
        "表达式合法且保证除数非零，结果在 64 位整数 `long long` 范围内。",
        "3 4 + 2 * 7 /", "2",
        R"(["遇到数字直接转 long long 压栈，遇到运算符弹出两个数。","注意减法和除法的顺序：先弹出的是右操作数 b，后弹出的是左操作数 a！","结果应计算 a op b 后再压回栈顶。"])",
        R"CPP(#include <iostream>
#include <stack>
#include <string>
using namespace std;

int main() {
    stack<long long> st;
    string tok;
    while (cin >> tok) {
        // TODO: 区分运算符与整数并维护栈状态
    }
    cout << (st.empty() ? 0 : st.top()) << '\n';
    return 0;
})CPP",
        "", "",
        R"CPP(#include <iostream>
#include <stack>
#include <string>
using namespace std;

int main() {
    stack<long long> st;
    string tok;
    while (cin >> tok) {
        if (tok == "+" || tok == "-" || tok == "*" || tok == "/") {
            long long b = st.top(); st.pop();
            long long a = st.top(); st.pop();
            if (tok == "+") st.push(a + b);
            else if (tok == "-") st.push(a - b);
            else if (tok == "*") st.push(a * b);
            else st.push(a / b);
        } else {
            st.push(stoll(tok));
        }
    }
    cout << (st.empty() ? 0 : st.top()) << '\n';
    return 0;
})CPP",
        "后缀表达式天然消除括号与优先级判断，是栈最典型的应用。切记弹出顺序：**先出 `b`（右），后出 `a`（左）**。",
        "[]", "", "[]",
        R"JSON([{"label":"四则混合","input":"3 4 + 2 * 7 /","expected":"2"},{"label":"含减法顺序","input":"10 3 - 2 *","expected":"14"},{"label":"负数操作数","input":"-5 8 + 3 *","expected":"9"}])JSON",
        81, false
    });

    // --- Chapter 3 ---
    problems.push_back({
        "p_408_301", "book_408_ds", "ch_408_3", 1, "DS-301", "求二叉树最大深度（核心函数）",
        "coding_func", 2, R"(["二叉树","DFS","递归"])",
        "给定一棵二叉树的根结点 `root`，请编写递归函数 `int maxDepth(TreeNode* root)` 计算并返回该二叉树的最大深度（空树深度为 0，单结点树深度为 1）。",
        "测试驱动通过先序序列（`-1` 表示空结点）自动建树。",
        "返回一个整数表示最大深度。",
        "结点数 0 ≤ n ≤ 10000。",
        "1 2 4 -1 -1 -1 3 -1 -1", "3",
        R"(["定义递归语义：maxDepth(node) 返回以 node 为根的子树高度。","空结点作为递归出口，直接返回 0。","非空结点返回 max(maxDepth(left), maxDepth(right)) + 1。"])",
        R"CPP(// struct TreeNode { int val; TreeNode *left, *right; };

int maxDepth(TreeNode* root) {
    // TODO: 返回二叉树的最大深度
    return 0;
})CPP",
        R"CPP(#include <algorithm>
#include <iostream>
using namespace std;
struct TreeNode {
    int val;
    TreeNode* left;
    TreeNode* right;
    explicit TreeNode(int x) : val(x), left(nullptr), right(nullptr) {}
};)CPP",
        R"CPP(static TreeNode* buildPre() {
    int x;
    if (!(cin >> x) || x == -1) return nullptr;
    TreeNode* node = new TreeNode(x);
    node->left = buildPre();
    node->right = buildPre();
    return node;
}
int main() {
    TreeNode* root = buildPre();
    cout << maxDepth(root) << '\n';
    return 0;
})CPP",
        R"CPP(int maxDepth(TreeNode* root) {
    if (!root) return 0;
    return max(maxDepth(root->left), maxDepth(root->right)) + 1;
})CPP",
        "二叉树后序分治思想：先分别求出左右子树深度，再取较大值加 1。时间复杂度 **O(n)**，递归栈空间最坏 **O(n)**（链状树），平均 **O(log n)**。",
        "[]", "", "[]",
        R"JSON([{"label":"一般树","input":"1 2 4 -1 -1 -1 3 -1 -1","expected":"3"},{"label":"空树","input":"-1","expected":"0"},{"label":"单结点","input":"9 -1 -1","expected":"1"},{"label":"右斜树","input":"1 -1 2 -1 3 -1 4 -1 -1","expected":"4"}])JSON",
        116, true
    });

    problems.push_back({
        "p_408_302", "book_408_ds", "ch_408_3", 2, "DS-302", "哈夫曼树带权路径长度 (WPL)",
        "coding_full", 2, R"(["哈夫曼树","优先队列","贪心"])",
        "给定 `n` 个叶子结点的正整数权值，请构造哈夫曼树并计算其最小带权路径长度 **WPL**。",
        "第一行输入整数 `n`；第二行输入 `n` 个正整数权值。",
        "输出最小 WPL（使用 `long long`）。",
        "1 ≤ n ≤ 100000，权值 ≤ 10^6。",
        "5\n1 2 2 5 9", "37",
        R"(["WPL 等于所有非叶子结点（合并过程中产生的内部结点）的权值之和！","使用 C++ 小根堆 priority_queue<long long, vector<long long>, greater<long long>>。","每次弹出最小的两个权值 a、b，累加 a + b 到 ans，并把 a + b 压回堆中，直到只剩 1 个元素。"])",
        R"CPP(#include <functional>
#include <iostream>
#include <queue>
#include <vector>
using namespace std;

int main() {
    int n;
    if (!(cin >> n)) return 0;
    priority_queue<long long, vector<long long>, greater<long long>> pq;
    for (int i = 0; i < n; ++i) {
        long long w; cin >> w;
        pq.push(w);
    }
    long long wpl = 0;
    // TODO: 贪心合并最小两棵子树并累加 WPL
    cout << wpl << '\n';
    return 0;
})CPP",
        "", "",
        R"CPP(#include <functional>
#include <iostream>
#include <queue>
#include <vector>
using namespace std;

int main() {
    int n;
    if (!(cin >> n)) return 0;
    priority_queue<long long, vector<long long>, greater<long long>> pq;
    for (int i = 0; i < n; ++i) {
        long long w; cin >> w;
        pq.push(w);
    }
    long long wpl = 0;
    while (pq.size() > 1) {
        long long a = pq.top(); pq.pop();
        long long b = pq.top(); pq.pop();
        long long s = a + b;
        wpl += s;
        pq.push(s);
    }
    cout << wpl << '\n';
    return 0;
})CPP",
        "贪心策略：每次合并权值最小的两棵子树，等价于把每次合并产生的新根权值计入总和。当 `n == 1` 时 `while (pq.size() > 1)` 不执行，WPL 为 `0`。",
        "[]", "", "[]",
        R"JSON([{"label":"教材经典例","input":"5\n1 2 2 5 9","expected":"37"},{"label":"两叶子","input":"2\n3 7","expected":"10"},{"label":"单叶子","input":"1\n10","expected":"0"},{"label":"高频等权","input":"4\n5 5 5 5","expected":"40"}])JSON",
        142, false
    });

    problems.push_back({
        "p_408_303", "book_408_ds", "ch_408_3", 3, "DS-303", "由遍历序列唯一确定二叉树",
        "choice", 1, R"(["二叉树","遍历序列"])",
        "下列遍历序列组合中，**不能**唯一确定一棵二叉树的是（ ）。",
        "", "", "", "", "",
        R"(["必须有一个序列能区分左右子树边界。","中序遍历位于根结点左右两边的元素分别属于左、右子树。","没有中序遍历时，单看先序+后序无法区分单个孩子在左还是在右。"])",
        "", "", "", "",
        "**先序 + 后序**只能确定根结点位置，无法在只有一个子结点时判断它是左孩子还是右孩子；而**中序**搭配先序、后序或层序中的任意一种都可以唯一确定二叉树。",
        R"JSON([{"key":"A","text":"先序序列 + 中序序列"},{"key":"B","text":"后序序列 + 中序序列"},{"key":"C","text":"层序序列 + 中序序列"},{"key":"D","text":"先序序列 + 后序序列"}])JSON",
        "D", "[]", "[]", 128, false
    });

    problems.push_back({
        "p_408_304", "book_408_ds", "ch_408_3", 4, "DS-304", "简述非递归中序遍历栈变化与复杂度",
        "short_answer", 3, R"(["二叉树","非递归遍历","简答分析"])",
        "请简要说明使用显式栈实现**非递归中序遍历**的核心执行步骤、循环终止条件，以及时间复杂度与最坏空间复杂度。",
        "", "", "", "", "",
        R"(["从根出发一路向左压栈到底。","出栈时访问该结点，再转向其右孩子。","循环条件是 cur != nullptr || !st.empty()。"])",
        "", "", "",
        R"CPP(void inorderIterative(TreeNode* root) {
    stack<TreeNode*> st;
    TreeNode* cur = root;
    while (cur || !st.empty()) {
        while (cur) {
            st.push(cur);
            cur = cur->left;
        }
        cur = st.top(); st.pop();
        visit(cur);
        cur = cur->right;
    }
})CPP",
        "关键在于保持“栈内结点均已访问其左路径入栈、等待出栈访问本身及转入右子树”。每个结点恰好入栈 1 次、出栈 1 次，时间复杂度 **O(n)**；最坏空间复杂度为树高，退化为斜树时为 **O(n)**。",
        "[]", "",
        R"JSON(["写出循环继续条件：cur != nullptr || !st.empty()","说明向左一路压栈到底，出栈时访问并令 cur = cur->right","正确给出时间复杂度 O(n)","正确指出最坏空间复杂度 O(n)（链状树），平均 O(log n)"])JSON",
        "[]", 136, false
    });

    // --- Chapter 4 ---
    problems.push_back({
        "p_408_401", "book_408_ds", "ch_408_4", 1, "DS-401", "有向图单源最短路 Dijkstra",
        "coding_full", 3, R"(["图论","Dijkstra","堆优化"])",
        "给定 `n` 个顶点（编号 `1..n`）、`m` 条带非负权有向边 `(u, v, w)` 与起点 `s`，请输出从 `s` 到各顶点的最短路径长度（不可达输出 `-1`）。",
        "第一行 `n m s`；接下来 `m` 行每行 `u v w`。",
        "一行 `n` 个整数，空格分隔。",
        "1 ≤ n ≤ 50000，0 ≤ m ≤ 100000，0 ≤ w ≤ 10^9。",
        "4 5 1\n1 2 2\n1 3 5\n2 3 1\n2 4 6\n3 4 2", "0 2 3 5",
        R"(["使用邻接表 vector<vector<pair<int,int>>> 存储边。","小根堆存放 {dist, u}；弹出时若 d > dist[u] 说明是过期状态，直接 continue。","松弛条件：if (dist[u] + w < dist[v]) 更新 dist[v] 并入堆。"])",
        R"CPP(#include <functional>
#include <iostream>
#include <queue>
#include <utility>
#include <vector>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, m, s;
    if (!(cin >> n >> m >> s)) return 0;
    vector<vector<pair<int, int>>> g(n + 1);
    for (int i = 0; i < m; ++i) {
        int u, v, w; cin >> u >> v >> w;
        g[u].push_back({v, w});
    }
    const long long INF = (1LL << 60);
    vector<long long> dist(n + 1, INF);
    // TODO: 实现堆优化 Dijkstra 并输出 dist[1..n]（不可达输出 -1）
    return 0;
})CPP",
        "", "",
        R"CPP(#include <functional>
#include <iostream>
#include <queue>
#include <utility>
#include <vector>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, m, s;
    if (!(cin >> n >> m >> s)) return 0;
    vector<vector<pair<int, int>>> g(n + 1);
    for (int i = 0; i < m; ++i) {
        int u, v, w; cin >> u >> v >> w;
        g[u].push_back({v, w});
    }
    const long long INF = (1LL << 60);
    vector<long long> dist(n + 1, INF);
    priority_queue<pair<long long, int>, vector<pair<long long, int>>, greater<pair<long long, int>>> pq;
    dist[s] = 0;
    pq.push({0, s});
    while (!pq.empty()) {
        auto [d, u] = pq.top(); pq.pop();
        if (d > dist[u]) continue;
        for (auto [v, w] : g[u]) {
            if (dist[u] + w < dist[v]) {
                dist[v] = dist[u] + w;
                pq.push({dist[v], v});
            }
        }
    }
    for (int i = 1; i <= n; ++i) {
        if (i > 1) cout << ' ';
        cout << (dist[i] >= INF ? -1 : dist[i]);
    }
    cout << '\n';
    return 0;
})CPP",
        "堆优化 Dijkstra 时间复杂度为 **O((n + m) log n)**，注意使用 `long long` 防止累加溢出，且务必保留 `if (d > dist[u]) continue;` 剪掉堆中旧条目。注意算法**不适用于含负权边**的图。",
        "[]", "", "[]",
        R"JSON([{"label":"教材标准图","input":"4 5 1\n1 2 2\n1 3 5\n2 3 1\n2 4 6\n3 4 2","expected":"0 2 3 5"},{"label":"含不可达顶点","input":"4 2 1\n1 2 3\n2 3 4","expected":"0 3 7 -1"},{"label":"重边取最短","input":"2 2 1\n1 2 10\n1 2 4","expected":"0 4"}])JSON",
        196, true
    });

    problems.push_back({
        "p_408_402", "book_408_ds", "ch_408_4", 2, "DS-402", "拓扑排序与有向无环图判定",
        "choice", 2, R"(["图论","拓扑排序","AOE网"])",
        "若一个有向图具有**唯一**的拓扑序列，则下列说法中一定正确的是（ ）。",
        "", "", "", "", "",
        R"(["拓扑序列唯一的充要条件不是“所有边构成完全图”。","在 Kahn 算法每一步，入度为 0 的待选顶点始终只能有 1 个。","想一想 1->2->3 和额外加一条边 1->3。"])",
        "", "", "", "",
        "若拓扑序列 `v1, v2, ..., vn` 唯一，则对每一对相邻顶点 `(vi, vi+1)` 必然存在有向边 `vi -> vi+1`（否则二者可交换）；因此必然存在一条经过所有顶点的哈密顿有向路径，但**不一定**是完全图或仅有 n-1 条边。",
        R"JSON([{"key":"A","text":"该有向图的边数一定恰为 n - 1"},{"key":"B","text":"该图入度为 0 的顶点和出度为 0 的顶点各有且仅有一个"},{"key":"C","text":"该图必定存在环路"},{"key":"D","text":"该图的邻接矩阵一定是上三角矩阵（不重新编号）"}])JSON",
        "B", "[]", "[]", 214, false
    });

    // --- Chapter 5 ---
    problems.push_back({
        "p_408_501", "book_408_ds", "ch_408_5", 1, "DS-501", "折半查找判定首个目标位置",
        "coding_full", 2, R"(["查找","二分查找","边界"])",
        "给定一个**非递减有序**整数数组 `a`（下标从 `0` 开始）和目标值 `target`，请找出 `target` 在数组中**第一次出现**的下标；若不存在则输出 `-1`。",
        "第一行 `n target`；第二行 `n` 个非递减整数。",
        "输出首个匹配的下标或 `-1`。",
        "0 ≤ n ≤ 100000，要求时间复杂度 O(log n)。",
        "7 5\n1 2 5 5 5 8 9", "2",
        R"(["闭区间 [l, r] 搜索，当 a[mid] >= target 时不要立刻返回，继续向左收缩 r = mid - 1。","注意计算 mid 使用 l + (r - l) / 2 避免溢出。","循环结束后检查 l < n && a[l] == target。"])",
        R"CPP(#include <iostream>
#include <vector>
using namespace std;

int main() {
    int n, target;
    if (!(cin >> n >> target)) return 0;
    vector<int> a(n);
    for (int i = 0; i < n; ++i) cin >> a[i];
    // TODO: 实现 lower_bound 二分查找首个 >= target 的位置
    cout << -1 << '\n';
    return 0;
})CPP",
        "", "",
        R"CPP(#include <iostream>
#include <vector>
using namespace std;

int main() {
    int n, target;
    if (!(cin >> n >> target)) return 0;
    vector<int> a(n);
    for (int i = 0; i < n; ++i) cin >> a[i];
    int l = 0, r = n - 1, ans = -1;
    while (l <= r) {
        int mid = l + (r - l) / 2;
        if (a[mid] >= target) {
            if (a[mid] == target) ans = mid;
            r = mid - 1;
        } else {
            l = mid + 1;
        }
    }
    cout << ans << '\n';
    return 0;
})CPP",
        "查找首个匹配位置属于左边界二分模板：命中 `a[mid] >= target` 时记录候选并继续左缩 `r = mid - 1`，确保返回最小下标。",
        "[]", "", "[]",
        R"JSON([{"label":"连续重复元素","input":"7 5\n1 2 5 5 5 8 9","expected":"2"},{"label":"目标不在数组中","input":"5 4\n1 2 3 5 6","expected":"-1"},{"label":"全相等数组","input":"4 3\n3 3 3 3","expected":"0"},{"label":"空数组","input":"0 5\n","expected":"-1"}])JSON",
        245, true
    });

    problems.push_back({
        "p_408_502", "book_408_ds", "ch_408_5", 2, "DS-502", "开放定址法与堆积现象分析",
        "short_answer", 2, R"(["散列表","冲突处理","简答分析"])",
        "请比较散列表冲突处理中**线性探测法**与**拉链法（链地址法）**的优缺点，并说明什么是“聚集（堆积）”现象以及它对查找性能的影响。",
        "", "", "", "", "",
        R"(["从装填因子 α 的上限、存储空间利用率、删除操作的难易度三方面比较。","线性探测容易导致相邻同义词和非同义词连成一片。","堆积会拉长平均查找长度 ASL，尤其是在高装填因子下急剧退化。"])",
        "", "", "", "",
        "**线性探测法**：实现简单、缓存友好，但装填因子必须 `< 1`，删除需做逻辑懒删除标记，且极易引发**聚集（一次堆积）**——不同哈希地址的元素抢占连续槽位，导致平均查找长度 `ASL` 大幅上升。**拉链法**：装填因子可 `>= 1`，删除结点简单且无非同义词堆积，但需额外指针空间且指针跳转影响缓存局部性。",
        "[]", "",
        R"JSON(["准确定义聚集现象（不同哈希值的记录在表中连续占据相邻位置）","比较两者装填因子限制（线性探测 < 1，拉链法可 ≥ 1）","提及删除操作差异（线性探测须懒删除标记防断链）","指出聚集会显著恶化查找成功与失败的 ASL"])JSON",
        "[]", 272, false
    });

    // --- Chapter 6 ---
    problems.push_back({
        "p_408_601", "book_408_ds", "ch_408_6", 1, "DS-601", "快速排序核心划分函数（核心函数）",
        "coding_func", 2, R"(["排序","快速排序","分治"])",
        "请实现经典快速排序的闭区间划分函数 `int partition(vector<int>& a, int low, int high)`：选取 `a[low]` 作为枢轴 `pivot`，重排区间 `[low, high]` 使枢轴左侧均 `≤ pivot`、右侧均 `≥ pivot`，并返回枢轴最终下标。",
        "评测驱动自动对 `[0, n-1]` 调用 `partition` 并验证左右分区性质。",
        "输出枢轴位置和合法分区校验结果 `OK`。",
        "1 ≤ n ≤ 100000。",
        "6\n49 38 65 97 76 13", "OK",
        R"(["用挖坑法：先暂存 pivot = a[low]，此时 low 是第一个坑。","先从右向左找第一个 < pivot 的元素填入 a[low]，再从左向右找第一个 > pivot 的元素填入 a[high]。","当 low == high 时，把 pivot 填回 a[low] 并返回 low！"])",
        R"CPP(// #include <vector> 已由驱动提供
int partition(vector<int>& a, int low, int high) {
    // TODO: 挖坑法实现快速排序一次划分，返回枢轴最终位置
    return low;
})CPP",
        R"CPP(#include <iostream>
#include <vector>
using namespace std;)CPP",
        R"CPP(int main() {
    int n;
    if (!(cin >> n)) return 0;
    vector<int> a(n);
    for (int i = 0; i < n; ++i) cin >> a[i];
    int pivotVal = a[0];
    int p = partition(a, 0, n - 1);
    bool ok = (p >= 0 && p < n && a[p] == pivotVal);
    for (int i = 0; i < p; ++i) if (a[i] > pivotVal) ok = false;
    for (int i = p + 1; i < n; ++i) if (a[i] < pivotVal) ok = false;
    cout << (ok ? "OK" : "FAIL") << '\n';
    return 0;
})CPP",
        R"CPP(int partition(vector<int>& a, int low, int high) {
    int pivot = a[low];
    while (low < high) {
        while (low < high && a[high] >= pivot) --high;
        a[low] = a[high];
        while (low < high && a[low] <= pivot) ++low;
        a[high] = a[low];
    }
    a[low] = pivot;
    return low;
})CPP",
        "教材标准“挖坑法”划分：内层循环务必写上 `low < high` 且使用 `>=` / `<=`（否则遇到相等元素会死循环）。划分时间复杂度 **O(n)**。",
        "[]", "", "[]",
        R"JSON([{"label":"教材经典序列","input":"6\n49 38 65 97 76 13","expected":"OK"},{"label":"全相同元素","input":"5\n7 7 7 7 7","expected":"OK"},{"label":"逆序数组","input":"5\n5 4 3 2 1","expected":"OK"},{"label":"已排序数组","input":"5\n1 2 3 4 5","expected":"OK"}])JSON",
        304, true
    });

    problems.push_back({
        "p_408_602", "book_408_ds", "ch_408_6", 2, "DS-602", "排序算法稳定性与最坏复杂度",
        "choice", 1, R"(["排序","稳定性","复杂度"])",
        "下列排序算法中，**既是稳定排序，且在最好/平均/最坏情况下时间复杂度均为 O(n log n)** 的是（ ）。",
        "", "", "", "", "",
        R"(["先排除不稳定的：快排、堆排、希尔、选择。","归并排序每趟合并时相等元素优先取左半边，天然稳定。","归并排序无论输入是否有序都严格二分递归合并，最坏仍为 O(n log n)。"])",
        "", "", "", "",
        "**归并排序（Merge Sort）** 是经典的稳定排序，无论输入序列是否有序，其时间复杂度恒为 **O(n log n)**，缺点是需要 **O(n)** 的辅助空间。",
        R"JSON([{"key":"A","text":"快速排序"},{"key":"B","text":"堆排序"},{"key":"C","text":"二路归并排序"},{"key":"D","text":"希尔排序"}])JSON",
        "C", "[]", "[]", 322, false
    });

    problems.push_back({
        "p_408_603", "book_408_ds", "ch_408_6", 3, "DS-603", "说明堆排序建堆为什么是 O(n) 而非 O(n log n)",
        "short_answer", 3, R"(["堆排序","复杂度证明","简答分析"])",
        "采用自底向上（从 `n/2` 到 `1`）的**筛选法建堆**时，为什么总体时间复杂度是 **O(n)** 而不是 O(n log n)？请给出关键推导思路。",
        "", "", "", "", "",
        R"(["不要粗略放大成每个结点都下滤 log n 层。","倒数第 h 层最多有 ceil(n / 2^(h+1)) 个结点，每个结点最多下滤 h 次。","利用等比级数错位相减求 Σ h / 2^h = 2，从而得总代价为 O(n)。"])",
        "", "", "", "",
        "假设完全二叉树高为 `H`，距离底部高度为 `h`（从 1 到 H）的层上结点数不超过 `n / 2^(h+1)`，且每个结点最多执行 `h` 次下滤比较。求和 `T(n) ≤ Σ n * h / 2^(h+1) = n/2 * Σ h / 2^h`。由于幂级数 `Σ_{h=1}^{∞} h / 2^h = 2` 收敛为常数，因此建堆总时间复杂度严格上界为 **O(n)**。",
        "[]", "",
        R"JSON(["指出自底向上建堆起点为最后一个非叶子结点 ⌊n/2⌋","给出各层结点数与最大下滤高度的反比关系","列出级数求和 Σ h / 2^h 收敛于常数 2","得出建堆 O(n) 与整体堆排序 O(n log n) 的结论"])JSON",
        "[]", 331, false
    });

    // =========================================================================
    // Books 2–4: 408 计组 (CO) / 操作系统 (OS) / 计算机网络 (CN)
    // =========================================================================
    seed_408_co(books, chapters, problems);
    seed_408_os(books, chapters, problems);
    seed_408_cn(books, chapters, problems);

    // =========================================================================
    // Book 5: 考研复试机试与 C/C++ 核心模板实战 (8 Problems, classic templates)
    // =========================================================================
    books.push_back({
        "book_retest_algo",
        "考研复试机试与 C/C++ 核心模板实战",
        "复试机试 & 算法模板",
        "",
        "精选考研复试机试高频算法模板题，全部支持「模板盲写校验」模式与本地多测试点自动判题。",
        "2026-12-28",
        true,
        ""
    });

    chapters.push_back({"ch_rt_1", "book_retest_algo", 1, "第 1 章｜双指针与前缀和", 1, 45, ""});
    chapters.push_back({"ch_rt_2", "book_retest_algo", 2, "第 2 章｜快速排序与贪心", 46, 92, ""});
    chapters.push_back({"ch_rt_3", "book_retest_algo", 3, "第 3 章｜并查集与字符串 KMP", 93, 148, ""});
    chapters.push_back({"ch_rt_4", "book_retest_algo", 4, "第 4 章｜动态规划经典模板", 149, 210, ""});

    problems.push_back({
        "p_rt_101", "book_retest_algo", "ch_rt_1", 1, "RT-101", "区间和快速查询（一维前缀和）",
        "coding_full", 1, R"(["前缀和","基础模板"])",
        "给定长度为 `n` 的数组与 `q` 次询问，每次询问区间 `[l, r]`（1-indexed）的元素和。",
        "第一行 `n q`；第二行 `n` 个整数；接下来 `q` 行每行 `l r`。",
        "输出 `q` 行，每行一个整数（使用 `long long`）。",
        "1 ≤ n, q ≤ 100000。",
        "5 2\n1 2 3 4 5\n1 3\n2 5", "6\n14",
        R"(["预处理 s[i] = s[i-1] + a[i]，约定 s[0] = 0。","区间 [l, r] 的和等于 s[r] - s[l-1]。","记得用 long long 防止求和溢出。"])",
        R"CPP(#include <iostream>
#include <vector>
using namespace std;

int main() {
    int n, q;
    if (!(cin >> n >> q)) return 0;
    vector<long long> s(n + 1, 0);
    // TODO: 构建前缀和数组并回答 q 次区间询问
    return 0;
})CPP",
        "", "",
        R"CPP(#include <iostream>
#include <vector>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, q;
    if (!(cin >> n >> q)) return 0;
    vector<long long> s(n + 1, 0);
    for (int i = 1; i <= n; ++i) {
        long long x; cin >> x;
        s[i] = s[i - 1] + x;
    }
    while (q--) {
        int l, r; cin >> l >> r;
        cout << (s[r] - s[l - 1]) << '\n';
    }
    return 0;
})CPP",
        "一维前缀和预处理 **O(n)**、单次查询 **O(1)**，下标从 1 开始能天然避免 `l == 0` 越界。",
        "[]", "", "[]",
        R"JSON([{"label":"常规区间","input":"5 2\n1 2 3 4 5\n1 3\n2 5","expected":"6\n14"},{"label":"单点与全段","input":"3 2\n-2 5 -1\n2 2\n1 3","expected":"5\n2"}])JSON",
        14, true
    });

    problems.push_back({
        "p_rt_102", "book_retest_algo", "ch_rt_1", 2, "RT-102", "最长无重复子串长度（滑动窗口）",
        "coding_full", 2, R"(["滑动窗口","双指针","哈希"])",
        "给定一个仅含可打印 ASCII 字符且不含空白的字符串 `s`，求不含重复字符的最长连续子串的长度。",
        "一行字符串 `s`。",
        "输出一个整数。",
        "1 ≤ |s| ≤ 100000。",
        "abcabcbb", "3",
        R"(["维护窗口 [l, r] 与每个字符最近一次出现的下标 last[256]。","当 r 扩展到字符 c 时，若 last[c] >= l，直接令 l = last[c] + 1。","每轮更新 ans = max(ans, r - l + 1) 并写回 last[c] = r。"])",
        R"CPP(#include <algorithm>
#include <iostream>
#include <string>
#include <vector>
using namespace std;

int main() {
    string s;
    if (!(cin >> s)) return 0;
    // TODO: 滑动窗口求最长无重复子串长度
    cout << 0 << '\n';
    return 0;
})CPP",
        "", "",
        R"CPP(#include <algorithm>
#include <iostream>
#include <string>
#include <vector>
using namespace std;

int main() {
    string s;
    if (!(cin >> s)) return 0;
    vector<int> last(256, -1);
    int l = 0, ans = 0;
    for (int r = 0; r < static_cast<int>(s.size()); ++r) {
        unsigned char c = static_cast<unsigned char>(s[r]);
        if (last[c] >= l) l = last[c] + 1;
        last[c] = r;
        ans = max(ans, r - l + 1);
    }
    cout << ans << '\n';
    return 0;
})CPP",
        "维护左指针单调右移，每个位置最多进出窗口各一次，时间复杂度 **O(n)**。",
        "[]", "", "[]",
        R"JSON([{"label":"常规","input":"abcabcbb","expected":"3"},{"label":"全相同","input":"bbbbbb","expected":"1"},{"label":"交错","input":"pwwkew","expected":"3"},{"label":"全不同","input":"abcdef","expected":"6"}])JSON",
        28, true
    });

    problems.push_back({
        "p_rt_201", "book_retest_algo", "ch_rt_2", 1, "RT-201", "手写快速排序全数组升序",
        "coding_full", 2, R"(["快速排序","分治","手写模板"])",
        "请不要直接调用 `std::sort`，手写快速排序算法将 `n` 个整数按升序排列后输出。",
        "第一行 `n`；第二行 `n` 个整数。",
        "一行升序排列后的 `n` 个整数，空格分隔。",
        "1 ≤ n ≤ 50000。",
        "6\n49 38 65 97 76 13", "13 38 49 65 76 97",
        R"(["使用 Hoare 双指针法取中点 pivot = a[(l + r) >> 1]，避免有序数据退化成 O(n^2)。","注意 i = l - 1, j = r + 1 配合 do...while 移动。","递归区间为 (l, j) 与 (j + 1, r)。"])",
        R"CPP(#include <algorithm>
#include <iostream>
#include <vector>
using namespace std;

void quickSort(vector<int>& a, int l, int r) {
    if (l >= r) return;
    // TODO: 手写 Hoare 双指针划分并递归排序
}

int main() {
    int n;
    if (!(cin >> n)) return 0;
    vector<int> a(n);
    for (int i = 0; i < n; ++i) cin >> a[i];
    quickSort(a, 0, n - 1);
    for (int i = 0; i < n; ++i) cout << (i ? " " : "") << a[i];
    cout << '\n';
    return 0;
})CPP",
        "", "",
        R"CPP(#include <algorithm>
#include <iostream>
#include <vector>
using namespace std;

void quickSort(vector<int>& a, int l, int r) {
    if (l >= r) return;
    int i = l - 1, j = r + 1;
    int pivot = a[l + ((r - l) >> 1)];
    while (i < j) {
        do { ++i; } while (a[i] < pivot);
        do { --j; } while (a[j] > pivot);
        if (i < j) swap(a[i], a[j]);
    }
    quickSort(a, l, j);
    quickSort(a, j + 1, r);
}

int main() {
    int n;
    if (!(cin >> n)) return 0;
    vector<int> a(n);
    for (int i = 0; i < n; ++i) cin >> a[i];
    quickSort(a, 0, n - 1);
    for (int i = 0; i < n; ++i) cout << (i ? " " : "") << a[i];
    cout << '\n';
    return 0;
})CPP",
        "Hoare 双向扫描 + 中点枢轴是最稳妥的竞赛/机试快排模板，平均 **O(n log n)** 且不易出现栈溢出或死循环。",
        "[]", "", "[]",
        R"JSON([{"label":"常规乱序","input":"6\n49 38 65 97 76 13","expected":"13 38 49 65 76 97"},{"label":"含重复与负数","input":"7\n3 -1 3 0 -1 5 2","expected":"-1 -1 0 2 3 3 5"},{"label":"单元素","input":"1\n42","expected":"42"}])JSON",
        58, true
    });

    problems.push_back({
        "p_rt_202", "book_retest_algo", "ch_rt_2", 2, "RT-202", "最多不相交活动安排（贪心）",
        "coding_full", 2, R"(["贪心","区间调度"])",
        "给定 `n` 个活动的起止时间 `[l, r]`，同一时间最多参加一个活动（前一个活动结束时间 ≤ 下一个开始时间即可衔接），求最多能参加多少个活动。",
        "第一行 `n`；接下来 `n` 行每行 `l r`。",
        "输出最大活动数。",
        "1 ≤ n ≤ 100000。",
        "4\n1 3\n2 4\n3 5\n5 7", "3",
        R"(["经典贪心结论：按右端点（结束时间）从小到大排序！","越早结束的活动，留给后面的空闲时间就越多。","维护上一个选中活动的结束时间 lastEnd，满足 l >= lastEnd 即选中并更新。"])",
        R"CPP(#include <algorithm>
#include <iostream>
#include <utility>
#include <vector>
using namespace std;

int main() {
    int n;
    if (!(cin >> n)) return 0;
    vector<pair<int, int>> seg(n);
    for (int i = 0; i < n; ++i) cin >> seg[i].first >> seg[i].second;
    // TODO: 按右端点排序并贪心计数
    cout << 0 << '\n';
    return 0;
})CPP",
        "", "",
        R"CPP(#include <algorithm>
#include <iostream>
#include <utility>
#include <vector>
using namespace std;

int main() {
    int n;
    if (!(cin >> n)) return 0;
    vector<pair<int, int>> seg(n);
    for (int i = 0; i < n; ++i) cin >> seg[i].first >> seg[i].second;
    sort(seg.begin(), seg.end(), [](const auto& a, const auto& b) {
        if (a.second != b.second) return a.second < b.second;
        return a.first < b.first;
    });
    int cnt = 0, lastEnd = -1e9;
    for (const auto& [l, r] : seg) {
        if (l >= lastEnd) {
            ++cnt;
            lastEnd = r;
        }
    }
    cout << cnt << '\n';
    return 0;
})CPP",
        "区间贪心核心：以结束时间升序排序，每次选最早结束且不冲突的活动，时间复杂度 **O(n log n)**。",
        "[]", "", "[]",
        R"JSON([{"label":"常规重叠","input":"4\n1 3\n2 4\n3 5\n5 7","expected":"3"},{"label":"嵌套区间","input":"3\n1 10\n2 3\n4 5","expected":"2"},{"label":"全不重叠","input":"3\n1 2\n3 4\n5 6","expected":"3"}])JSON",
        74, false
    });

    problems.push_back({
        "p_rt_301", "book_retest_algo", "ch_rt_3", 1, "RT-301", "并查集连通块统计",
        "coding_full", 2, R"(["并查集","路径压缩","图论基础"])",
        "给定 `n` 个节点（编号 `1..n`）和 `m` 条无向连接关系，请使用**带路径压缩的并查集**输出图中最终有多少个连通分量。",
        "第一行 `n m`；接下来 `m` 行每行 `u v`。",
        "输出一个整数（连通分量个数）。",
        "1 ≤ n ≤ 100000，0 ≤ m ≤ 200000。",
        "5 3\n1 2\n2 3\n4 5", "2",
        R"(["初始化 fa[i] = i，初始连通分量数 comps = n。","find(x) 时顺手做路径压缩：return fa[x] == x ? x : fa[x] = find(fa[x]);","合并 u、v 时若根不同则 fa[ru] = rv 并令 comps--。"])",
        R"CPP(#include <iostream>
#include <numeric>
#include <vector>
using namespace std;

int main() {
    int n, m;
    if (!(cin >> n >> m)) return 0;
    // TODO: 初始化并查集并统计最终连通块个数
    cout << n << '\n';
    return 0;
})CPP",
        "", "",
        R"CPP(#include <iostream>
#include <numeric>
#include <vector>
using namespace std;

struct DSU {
    vector<int> fa;
    int comps;
    explicit DSU(int n) : fa(n + 1), comps(n) {
        iota(fa.begin(), fa.end(), 0);
    }
    int find(int x) {
        return fa[x] == x ? x : fa[x] = find(fa[x]);
    }
    void unite(int a, int b) {
        a = find(a); b = find(b);
        if (a != b) { fa[a] = b; --comps; }
    }
};

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, m;
    if (!(cin >> n >> m)) return 0;
    DSU dsu(n);
    for (int i = 0; i < m; ++i) {
        int u, v; cin >> u >> v;
        dsu.unite(u, v);
    }
    cout << dsu.comps << '\n';
    return 0;
})CPP",
        "路径压缩并查集单次操作均摊接近常数 **O(α(n))**，注意只有当两个节点的根确实不相同时才将 `comps` 减 1（防止重边/自环重复减）。",
        "[]", "", "[]",
        R"JSON([{"label":"两个连通块","input":"5 3\n1 2\n2 3\n4 5","expected":"2"},{"label":"含重边自环","input":"4 3\n1 2\n2 1\n3 3","expected":"3"},{"label":"全部连通","input":"4 3\n1 2\n2 3\n3 4","expected":"1"}])JSON",
        102, true
    });

    problems.push_back({
        "p_rt_302", "book_retest_algo", "ch_rt_3", 2, "RT-302", "KMP 字符串模式匹配（首次位置）",
        "coding_full", 3, R"(["字符串","KMP","前缀函数"])",
        "给定文本串 `s` 与模式串 `p`，使用 **KMP 算法**在 O(|s| + |p|) 时间内找出 `p` 在 `s` 中首次出现的 0-indexed 下标；不存在输出 `-1`。",
        "两行分别输入 `s` 和 `p`。",
        "输出一个整数（下标或 `-1`）。",
        "1 ≤ |s|, |p| ≤ 100000。",
        "ababcabcacbab\nabcac", "5",
        R"(["构建前缀函数 pi[i]，表示 p[0..i] 最长相等真前后缀长度。","失配时不要回退文本串指针 i，只需令 j = pi[j - 1] 继续比较。","当 j == p.size() 时说明完全匹配，返回 i - j + 1。"])",
        R"CPP(#include <iostream>
#include <string>
#include <vector>
using namespace std;

int main() {
    string s, p;
    if (!(cin >> s >> p)) return 0;
    // TODO: 实现 KMP 前缀函数与线性匹配
    cout << -1 << '\n';
    return 0;
})CPP",
        "", "",
        R"CPP(#include <iostream>
#include <string>
#include <vector>
using namespace std;

int main() {
    string s, p;
    if (!(cin >> s >> p)) return 0;
    int m = static_cast<int>(p.size());
    vector<int> pi(m, 0);
    for (int i = 1, j = 0; i < m; ++i) {
        while (j > 0 && p[i] != p[j]) j = pi[j - 1];
        if (p[i] == p[j]) ++j;
        pi[i] = j;
    }
    int ans = -1;
    for (int i = 0, j = 0; i < static_cast<int>(s.size()); ++i) {
        while (j > 0 && s[i] != p[j]) j = pi[j - 1];
        if (s[i] == p[j]) ++j;
        if (j == m) { ans = i - m + 1; break; }
    }
    cout << ans << '\n';
    return 0;
})CPP",
        "前缀函数版 KMP 代码仅需 15 行，无须处理 `-1` 哨兵下标，且彻底避免主串指针回退，稳定 **O(n + m)**。",
        "[]", "", "[]",
        R"JSON([{"label":"教材经典串","input":"ababcabcacbab\nabcac","expected":"5"},{"label":"未匹配","input":"abcdef\nghi","expected":"-1"},{"label":"头部命中","input":"aaaaab\naaa","expected":"0"}])JSON",
        126, true
    });

    problems.push_back({
        "p_rt_401", "book_retest_algo", "ch_rt_4", 1, "RT-401", "0-1 背包最大价值（滚动数组）",
        "coding_full", 2, R"(["动态规划","0-1背包","模板"])",
        "有 `n` 件物品和一个容量为 `W` 的背包。第 `i` 件物品体积为 `w[i]`、价值为 `v[i]`，每件物品最多选一次，求能装入背包的最大总价值。",
        "第一行 `n W`；接下来 `n` 行每行 `w v`。",
        "输出最大总价值。",
        "1 ≤ n ≤ 1000，1 ≤ W ≤ 10000。",
        "4 5\n1 2\n2 4\n3 4\n4 5", "8",
        R"(["定义 dp[j] 表示容量不超过 j 时的最大价值。","0-1 背包空间压缩时，内层容量循环必须**从大到小倒序**遍历！","转移方程：dp[j] = max(dp[j], dp[j - w] + v)。"])",
        R"CPP(#include <algorithm>
#include <iostream>
#include <vector>
using namespace std;

int main() {
    int n, W;
    if (!(cin >> n >> W)) return 0;
    vector<int> dp(W + 1, 0);
    for (int i = 0; i < n; ++i) {
        int w, v; cin >> w >> v;
        // TODO: 倒序更新一维 0-1 背包 DP
    }
    cout << dp[W] << '\n';
    return 0;
})CPP",
        "", "",
        R"CPP(#include <algorithm>
#include <iostream>
#include <vector>
using namespace std;

int main() {
    int n, W;
    if (!(cin >> n >> W)) return 0;
    vector<int> dp(W + 1, 0);
    for (int i = 0; i < n; ++i) {
        int w, v; cin >> w >> v;
        for (int j = W; j >= w; --j) {
            dp[j] = max(dp[j], dp[j - w] + v);
        }
    }
    cout << dp[W] << '\n';
    return 0;
})CPP",
        "倒序遍历保证本轮读到的 `dp[j - w]` 仍来自**上一层（未放入当前物品）**，避免同一件物品被重复放入；时间 **O(nW)**，空间 **O(W)**。",
        "[]", "", "[]",
        R"JSON([{"label":"常规4件物品","input":"4 5\n1 2\n2 4\n3 4\n4 5","expected":"8"},{"label":"容量不够装任何","input":"2 2\n3 10\n4 20","expected":"0"},{"label":"恰好装满","input":"3 6\n2 3\n4 7\n6 9","expected":"10"}])JSON",
        162, true
    });

    problems.push_back({
        "p_rt_402", "book_retest_algo", "ch_rt_4", 2, "RT-402", "最长严格上升子序列 LIS",
        "coding_full", 3, R"(["动态规划","二分","LIS"])",
        "给定长度为 `n` 的整数序列 `a`，求其**最长严格递增子序列**的长度。",
        "第一行 `n`；第二行 `n` 个整数。",
        "输出最长严格上升子序列长度。",
        "1 ≤ n ≤ 100000，要求 O(n log n)（小数据 O(n^2) 也可参考理解）。",
        "6\n10 9 2 5 3 7", "3",
        R"(["维护 tails 数组：tails[k] 记录长度为 k+1 的上升子序列的最小末尾元素。","严格递增使用 lower_bound 找到首个 >= x 的位置替换；非严格递增则用 upper_bound。","最终 tails.size() 就是 LIS 长度（注意 tails 本身不一定是合法子序列）。"])",
        R"CPP(#include <algorithm>
#include <iostream>
#include <vector>
using namespace std;

int main() {
    int n;
    if (!(cin >> n)) return 0;
    vector<int> tails;
    for (int i = 0; i < n; ++i) {
        int x; cin >> x;
        // TODO: 贪心 + lower_bound 维护 tails 数组
    }
    cout << tails.size() << '\n';
    return 0;
})CPP",
        "", "",
        R"CPP(#include <algorithm>
#include <iostream>
#include <vector>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n;
    if (!(cin >> n)) return 0;
    vector<int> tails;
    for (int i = 0; i < n; ++i) {
        int x; cin >> x;
        auto it = lower_bound(tails.begin(), tails.end(), x);
        if (it == tails.end()) tails.push_back(x);
        else *it = x;
    }
    cout << tails.size() << '\n';
    return 0;
})CPP",
        "贪心 + 二分将 LIS 从 O(n²) 优化至 **O(n log n)**。易错点：严格递增必须用 `lower_bound`，不能误用 `upper_bound`。",
        "[]", "", "[]",
        R"JSON([{"label":"经典序列","input":"6\n10 9 2 5 3 7","expected":"3"},{"label":"严格递减","input":"4\n9 7 5 3","expected":"1"},{"label":"全相同元素","input":"5\n4 4 4 4 4","expected":"1"},{"label":"整体递增","input":"5\n1 3 5 7 9","expected":"5"}])JSON",
        186, true
    });

    // =========================================================================
    // Book 3: 数据结构课程库精华（第 7–12 章同步，共 32 题，显式标注来源与重合考点）
    // =========================================================================
    std::vector<DsChapter> ds_chaps;
    std::vector<DsLesson> ds_lessons;
    ds_seed::seed_ch7_ch10(ds_chaps, ds_lessons);
    ds_seed::seed_ch11_ch13(ds_chaps, ds_lessons);

    books.push_back({
        "book_ds_course_core",
        "数据结构课程库精华（第 7–12 章同步）",
        "课程库同步 · Ch7-12",
        "",
        "从「数据结构」课程库同步第 7–12 章核心编程题（共 32 题，已剔除 408 超纲的第 13 章），全部标注课程来源；与《408 精选》《复试模板》重合考点均已显式标注差异，避免重复困惑。",
        "2026-12-28",
        true,
        ""
    });

    struct OverlapInfo {
        const char* badge;
        const char* note;
    };
    const std::map<std::string, OverlapInfo> overlap_map = {
        {"ex_7_1",    {"同考点:DS-203进阶", "与《408 精选》DS-203 同考点（DS-203 为后缀表达式，本题为中缀含括号四则运算进阶版）"}},
        {"ex_7_3a_1", {"同考点:DS-101完整版", "与《408 精选》DS-101 同考点（DS-101 为核心函数补全版，本题为独立完整程序版）"}},
        {"ex_9_6",    {"同考点:RT-301", "与《复试模板》RT-301 同考点（课程库同步原题，可配合课程动画巩固）"}},
        {"ex_9_7",    {"配套:DS-603实战", "与《408 精选》DS-603 配套（DS-603 为建堆复杂度简答题，本题为手写堆排序编码实战）"}},
        {"ex_9_8",    {"同考点:DS-302", "与《408 精选》DS-302 同考点（课程库同步版）"}},
        {"ex_10_4a",  {"同考点:DS-401", "与《408 精选》DS-401 同考点（课程库同步版）"}},
        {"ex_10_6",   {"配套:DS-402实战", "与《408 精选》DS-402 配套（DS-402 为概念选择题，本题为字典序拓扑排序编程实战）"}},
        {"ex_11_3",   {"同考点:RT-402", "与《复试模板》RT-402 同考点（课程库同步版）"}},
        {"ex_11_7_1", {"同考点:RT-401", "与《复试模板》RT-401 同考点（课程库同步版）"}},
        {"ex_12_2",   {"同考点:RT-302进阶", "与《复试模板》RT-302 同考点（RT-302 求首次出现位置，本题为含重叠出现次数统计进阶版）"}}
    };

    auto parse_ch_num = [](const std::string& cid) -> int {
        if (cid.size() <= 2 || cid.rfind("ch", 0) != 0) return -1;
        try {
            return std::stoi(cid.substr(2));
        } catch (...) {
            return -1;
        }
    };

    auto clean_ds_title = [](const std::string& raw) -> std::string {
        for (const char* pfx : {"练习 1：", "练习 2：", "练习 3：", "练习："}) {
            std::string sp(pfx);
            if (raw.rfind(sp, 0) == 0) return raw.substr(sp.size());
        }
        return raw;
    };

    std::set<std::string> allowed_chaps;
    std::map<std::string, int> chap_num_map;
    std::map<std::string, std::string> chap_id_map;
    int chap_sort = 1;
    for (const auto& dc : ds_chaps) {
        int cnum = parse_ch_num(dc.id);
        if (cnum < 7 || cnum > 12) continue;
        std::string scid = "ch_kc_" + std::to_string(cnum);
        allowed_chaps.insert(dc.id);
        chap_num_map[dc.id] = cnum;
        chap_id_map[dc.id] = scid;
        chapters.push_back({scid, "book_ds_course_core", chap_sort++, dc.title, 1, 1, ""});
    }

    std::map<std::string, int> chap_prob_seq;
    int global_sort = 1;
    for (const auto& les : ds_lessons) {
        if (allowed_chaps.count(les.chapter_id) == 0) continue;
        int cnum = chap_num_map[les.chapter_id];
        const std::string& scid = chap_id_map[les.chapter_id];
        int diff = (cnum <= 8) ? 2 : 3;

        for (const auto& ex : les.exercises) {
            int seq_in_ch = ++chap_prob_seq[les.chapter_id];
            std::string dcode = "KC-" + std::to_string(cnum * 100 + seq_in_ch);
            std::string kind = (!ex.driver_prefix.empty() || !ex.driver_suffix.empty())
                ? "coding_func" : "coding_full";

            JsonValue tags = JsonValue::make_array();
            tags.push_back("课程库同步");
            tags.push_back("源自课程库 " + les.id);

            auto oit = overlap_map.find(ex.id);
            std::string stmt;
            if (oit != overlap_map.end()) {
                tags.push_back(oit->second.badge);
                stmt = "> **来源与重合标注**：同步自「数据结构课程库」第 " + les.id +
                       " 节（" + les.title + "）；" + oit->second.note + "。\n\n" + ex.prompt;
            } else {
                stmt = "> **来源标注**：同步自「数据结构课程库」第 " + les.id +
                       " 节（" + les.title + "），已纳入每日备考计划与错题回炉。\n\n" + ex.prompt;
            }

            std::string analysis = "**课程库参考信息**：" + les.source_ref;
            if (!les.time_comp.empty() || !les.space_comp.empty()) {
                analysis += " · 时间复杂度 `" + les.time_comp + "` · 空间复杂度 `" + les.space_comp + "`";
            }
            analysis += "\n\n可前往左侧主导航「数据结构」→ `" + les.id + "` 观看配套彩色教程与算法动画演示。";

            JsonValue hints = JsonValue::make_array();
            hints.push_back("本题同步自「数据结构课程库」第 " + les.id + " 节，先对照时间复杂度 `" + les.time_comp + "` 确定核心数据结构。");
            hints.push_back("检查边界输入、空集/单元素情况及整数溢出（必要时改用 `long long`）。");

            problems.push_back({
                "p_kc_" + ex.id,
                "book_ds_course_core",
                scid,
                global_sort++,
                dcode,
                clean_ds_title(ex.title),
                kind,
                diff,
                tags.dump(-1),
                stmt,
                "",
                "",
                "",
                ex.sample_input,
                ex.expected_output,
                hints.dump(-1),
                ex.starter_code,
                ex.driver_prefix,
                ex.driver_suffix,
                ex.solution_code,
                analysis,
                "[]",
                "",
                "[]",
                ex.tests_json,
                0,
                false
            });
        }
    }
}

} // namespace study_seed
} // namespace omni
