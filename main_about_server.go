//go:build server

package main

import (
	"github.com/wailsapp/wails/v3/pkg/application"
)

// installAboutMenu is a no-op in Wails' server build, which has no application menu and does not
// define application.DefaultApplicationMenu (#242).
func installAboutMenu(*application.App, func()) {}
