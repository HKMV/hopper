package tasks

import (
	"strings"
	"testing"

	"github.com/HKMV/hopper/internal/planner"
)

func TestMatchRequestContent(t *testing.T) {
	task := planner.Task{ID: 6, Text: "原文\n" + strings.Repeat("仓", 32) + "冷链校验码", Headline: "订单导出", Acceptance: "条码验证", Reference: "接口 Beta", Project: "Sales", Module: "Order", Owner: "Ava", Source: "记事本", SourcePerson: "苏晓", Design: `{"context":"private","technical":{"body":"Redis 缓存","history":[{"body":"deprecated"}]},"ux":{"approved":"侧栏"},"ui":{"body":"深色"},"requirements":{"body":"用户权限"}}`}
	for _, term := range []string{"#6", "订单", "ava", "原文", "冷链校验码", "条码", "beta", "sales", "order", "记事本", "苏晓", "redis", "侧栏", "深色", "用户权限"} {
		snippet, matched := matchTask(task, term)
		if !matched || (term == "冷链校验码" && !strings.HasPrefix(snippet, "…")) {
			t.Errorf("%q missing or poorly clipped: %q", term, snippet)
		}
	}
	for _, term := range []string{"deprecated", "private", "history"} {
		if _, ok := matchTask(task, term); ok {
			t.Fatalf("leaked non-document content %q", term)
		}
	}
}
