---
date: 2026-12-24 15:32:05
title: 介绍一下 PPO 算法
level: L1
freq: 18
permalink: /cards/ppo-base
type: card
categories:
  - 强化学习基础
tags:
  - 强化学习基础
---

# 介绍一下 PPO 算法

PPO 算法是一种 on-policy 的策略梯度强化学习算法，通常用 Actor-Critic 框架。它想解决的问题是策略梯度方法更新步子太大会导致策略崩掉，步子太小又学得慢。PPO 的核心思想是每次更新策略时，限制新策略和旧策略的差异，让更新既稳定又高效。

具体来说，我们有一个 Actor 网络输出动作概率，一个 Critic 网络估计状态价值。先用当前策略采样一批轨迹，计算优势函数$A_t$，然后用 PPO 的 clipped objective 更新 Actor。

训练流程一般是：
- 用当前策略和环境交互，收集一批 rollout；
- 用 Critic 和 GAE 计算回报和目标值，得到优势函数
- 对同一批数据做多个 epoch 的 minibatch 更新；
- Actor 用 clipped surrogate loss，Critic 用价值回归 loss，通常再加一个熵正则鼓励探索；
- 更新完后丢弃这批旧数据，再用新策略采样，因为 PPO 是 on-policy 的



