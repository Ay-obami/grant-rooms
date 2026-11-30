package grantrooms

import (
	"chain"
	"chain/runtime/unsafe"
	"crypto/bech32"
	"strconv"
	"strings"
	"unicode/utf8"
)

const maxLabelBytes = 80
const maxID = 9223372036854775807

type Program struct {
	ID        int64
	Owner     address
	Name      string
	Template  string
	RoomCount int64
}

type Room struct {
	ID          int64
	ProgramID   int64
	Manager     address
	Name        string
	Team        string
	Treasury    address
	Allocated   int64
}

var (
	lastProgramID int64
	lastRoomID    int64
	programs      = make(map[int64]Program)
	rooms         = make(map[int64]Room)
	programRooms  = make(map[int64]map[int64]int64)
)

func directSetupCaller(cur realm) address {
	caller := cur.Previous()
	if !caller.IsUserCall() {
		panic("direct user call required")
	}
	if len(unsafe.OriginSend()) != 0 {
		panic("setup does not accept attached funds")
	}
	return caller.Address()
}

func cleanLabel(label string) string {
	label = strings.TrimSpace(label)
	if len(label) == 0 || len(label) > maxLabelBytes || !utf8.ValidString(label) {
		panic("label must contain 1 to 80 UTF-8 bytes")
	}
	return label
}

func checkManager(manager address) {
	value := string(manager)
	if len(value) != 40 || value != strings.ToLower(value) {
		panic("invalid manager address")
	}
	prefix, payload, err := bech32.DecodeToBase256(value)
	if err != nil || prefix != "g" || len(payload) != 20 || strings.Trim(string(payload), "\x00") == "" {
		panic("invalid manager address")
	}
}

func nextID(last int64) int64 {
	if last == maxID {
		panic("ID range exhausted")
	}
	return last + 1
}

func roomSubpath(id int64) string {
	return "rooms/" + strconv.FormatInt(id, 10)
}

func CreateProgram(cur realm, name string, template string) int64 {
	owner := directSetupCaller(cur)
	name = cleanLabel(name)
	switch template {
	case "ecosystem", "foundation", "campus", "custom":
	default:
		panic("unknown program template")
	}
	id := nextID(lastProgramID)
	programs[id] = Program{ID: id, Owner: owner, Name: name, Template: template}
	programRooms[id] = make(map[int64]int64)
	lastProgramID = id
	return id
}

func AddRoom(cur realm, programID int64, name string, team string, manager address, allocated int64) (int64, address) {
	owner := directSetupCaller(cur)
	program := ReadProgram(programID)
	if program.Owner != owner {
		panic("program owner required")
	}
	name = cleanLabel(name)
	team = cleanLabel(team)
	checkManager(manager)
	if allocated <= 0 {
		panic("allocation must be positive")
	}
	id := nextID(lastRoomID)
	treasury := chain.DerivePkgSubAddr(cur.PkgPath(), roomSubpath(id))
	rooms[id] = Room{
		ID: id, ProgramID: programID, Manager: manager, Name: name,
		Team: team, Treasury: treasury, Allocated: allocated,
	}
	program.RoomCount++
	programRooms[programID][program.RoomCount] = id
	programs[programID] = program
	lastRoomID = id
	return id, treasury
}

func ReadProgram(id int64) Program {
	program, exists := programs[id]
	if !exists {
		panic("program not found")
	}
	return program
}

func ReadRoom(id int64) Room {
	room, exists := rooms[id]
	if !exists {
		panic("room not found")
	}
	return room
}

// ProgramRoomID returns the room at a one-based position in creation order.
func ProgramRoomID(programID int64, position int64) int64 {
	program := ReadProgram(programID)
	if position < 1 || position > program.RoomCount {
		panic("room position out of range")
	}
	return programRooms[programID][position]
}
