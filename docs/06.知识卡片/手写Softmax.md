---
date: 2026-12-17 15:32:05
title: 手写 Softmax 并说明数值稳定处理
level: L1
freq: 12
type: card
kind: code
categories:
  - 手撕代码
permalink: /cards/handwrite-softmax
tags:
  - 手撕代码
  - 深度学习
---

# 手写 Softmax 并说明数值稳定处理

## 要点

- 分子分母同乘 $\exp(-\max_i x_i)$，避免 `exp` 上溢成 `inf`；
- 减去最大值后 softmax 结果不变；
- 反向传播：$\frac{\partial L}{\partial x_i} = p_i\left(g_i - \sum_j p_j g_j\right)$。

## 实现

```python
import numpy as np


def softmax(x: np.ndarray) -> np.ndarray:
    """数值稳定的 softmax，沿最后一维归一化。"""
    x = np.asarray(x, dtype=np.float64)
    x = x - x.max(axis=-1, keepdims=True)   # 平移：结果不变，避免 exp 溢出
    e = np.exp(x)
    return e / e.sum(axis=-1, keepdims=True)
```

## 追问

- 为什么减最大值而不是任意常数？减最大值保证指数项 $\le 1$，不会上溢。
- 为什么必须做？直接 `exp(x) / sum(exp(x))`，$x$ 稍大（比如 1000）就得到 `inf / inf = nan`。
