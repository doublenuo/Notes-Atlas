---
date: 2026-12-17 15:32:05
title: PPO 和 TRPO 的区别是什么？
level: L2
freq: 18
permalink: /cards/ppo-vs-trpo
type: card
categories:
  - 强化学习基础
tags:
  - 强化学习
  - 算法原理
---

# PPO 和 TRPO 的区别是什么？

**一句话**：TRPO 用「信赖域约束」硬限制每一步策略更新的幅度，PPO 把同样的意图做成无约束优化 —— 用裁剪后的替代目标。

## TRPO

$$
\max_\theta \; \mathbb{E}\left[ \frac{\pi_\theta(a|s)}{\pi_{\theta_{\text{old}}}(a|s)} A(s,a) \right]
\quad \text{s.t.} \quad
\mathbb{E}\left[ D_{\mathrm{KL}}\big(\pi_{\theta_{\text{old}}} \,\|\, \pi_\theta\big) \right] \le \delta
$$

- 需要对 KL 约束做二阶近似（Fisher 信息矩阵）+ 共轭梯度 + 线搜索，实现重、每步开销大。
- 换来的是单调改进的理论保证。

## PPO

把 KL 约束换成对概率比的裁剪：

$$
L^{\text{CLIP}}(\theta) = \mathbb{E}\left[ \min\big( r_t(\theta) A_t,\; \operatorname{clip}(r_t(\theta), 1-\epsilon, 1+\epsilon) A_t \big) \right]
$$

- 只需要一阶优化（Adam），同一批数据可以多轮更新（PPO epochs）。
- 约束变「软」了：靠 $\epsilon$ 控制步长，不再有单调改进保证。

## 易错点

- **PPO 不是 KL 约束的精确近似**：它只是抑制过大的更新，实践中常再加自适应 KL 惩罚或 early stopping。
- **ratio 的方向**：$r_t(\theta)=\frac{\pi_\theta(a_t|s_t)}{\pi_{\theta_{\text{old}}}(a_t|s_t)}$，分母是采样时的旧策略。
- 裁剪只在「优势方向」生效：$A_t>0$ 时上界起作用，$A_t<0$ 时下界起作用。
