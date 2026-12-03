package jobs

import (
	"errors"
	"sync"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/proto"

	"github.com/devileya/my-portfolio/internal/jobs/browser"
)

// ErrNoRemote means no sign-in window is open on the worker for the portal.
var ErrNoRemote = errors.New("no sign-in is open on the worker")

// Remote lets the dashboard see and drive the Chrome tab a sign-in task has
// open, so a login or CAPTCHA can be completed from any device. Only a worker
// running inside the server process (JOBS_WORKER=embedded) can attach.
type Remote struct {
	mu    sync.Mutex
	pages map[string]*rod.Page
}

func (r *Remote) Attach(portal string, p *rod.Page) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.pages == nil {
		r.pages = map[string]*rod.Page{}
	}
	r.pages[portal] = p
	_, _ = p.Activate()
}

func (r *Remote) Detach(portal string, p *rod.Page) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.pages[portal] == p {
		delete(r.pages, portal)
	}
}

func (r *Remote) page(portal string) (*rod.Page, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if p := r.pages[portal]; p != nil {
		return p, nil
	}
	return nil, ErrNoRemote
}

// State reports whether a tab is attached and its current URL.
func (r *Remote) State(portal string) (active bool, url string) {
	p, err := r.page(portal)
	if err != nil {
		return false, ""
	}
	return true, browser.URL(p)
}

// Frame is a JPEG of the tab.
func (r *Remote) Frame(portal string) ([]byte, error) {
	p, err := r.page(portal)
	if err != nil {
		return nil, err
	}
	return browser.Screenshot(p)
}

// RemoteEvent is one input from the dashboard. X and Y are pixels of the
// frame as served.
type RemoteEvent struct {
	Type string  `json:"type"` // click | scroll | text | key
	X    float64 `json:"x"`
	Y    float64 `json:"y"`
	DY   float64 `json:"dy"`
	Text string  `json:"text"`
	Key  string  `json:"key"`
}

var specialKeys = map[string]struct {
	code int
	text string
}{
	"Enter":      {13, "\r"},
	"Backspace":  {8, ""},
	"Tab":        {9, ""},
	"Escape":     {27, ""},
	"Delete":     {46, ""},
	"ArrowLeft":  {37, ""},
	"ArrowUp":    {38, ""},
	"ArrowRight": {39, ""},
	"ArrowDown":  {40, ""},
	"Home":       {36, ""},
	"End":        {35, ""},
}

func (r *Remote) Input(portal string, ev RemoteEvent) error {
	p, err := r.page(portal)
	if err != nil {
		return err
	}
	p = p.Timeout(10 * time.Second)
	switch ev.Type {
	case "click":
		btn := proto.InputMouseButtonLeft
		for _, e := range []proto.InputDispatchMouseEvent{
			{Type: proto.InputDispatchMouseEventTypeMouseMoved, X: ev.X, Y: ev.Y},
			{Type: proto.InputDispatchMouseEventTypeMousePressed, X: ev.X, Y: ev.Y, Button: btn, ClickCount: 1},
			{Type: proto.InputDispatchMouseEventTypeMouseReleased, X: ev.X, Y: ev.Y, Button: btn, ClickCount: 1},
		} {
			if err := e.Call(p); err != nil {
				return err
			}
		}
	case "scroll":
		return proto.InputDispatchMouseEvent{
			Type: proto.InputDispatchMouseEventTypeMouseWheel, X: ev.X, Y: ev.Y, DeltaY: ev.DY,
		}.Call(p)
	case "text":
		if ev.Text == "" || len(ev.Text) > 2000 {
			return errors.New("bad text")
		}
		return proto.InputInsertText{Text: ev.Text}.Call(p)
	case "key":
		k, ok := specialKeys[ev.Key]
		if !ok {
			return errors.New("unsupported key")
		}
		down := proto.InputDispatchKeyEvent{
			Type: proto.InputDispatchKeyEventTypeRawKeyDown, Key: ev.Key,
			WindowsVirtualKeyCode: k.code,
		}
		if k.text != "" {
			down.Type, down.Text = proto.InputDispatchKeyEventTypeKeyDown, k.text
		}
		if err := down.Call(p); err != nil {
			return err
		}
		return proto.InputDispatchKeyEvent{
			Type: proto.InputDispatchKeyEventTypeKeyUp, Key: ev.Key, WindowsVirtualKeyCode: k.code,
		}.Call(p)
	default:
		return errors.New("unknown event")
	}
	return nil
}
