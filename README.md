# MM Randomizer Tracker

A live tracker for Majora's Mask randomizers. Checks are marked the moment you get them, with no manual clicking and no need to save first.

- **Majora's Mask 3D Randomizer:** reads your game straight from the Azahar emulator while you play.
- **MMRecompRando**, the randomizer for Majora's Mask: Recompiled on PC: solo seeds from the seed and save files the game writes, and Archipelago multiworld games by joining the room as a tracker.

Work in progress.

## Download

Get the latest version from the [Releases](https://github.com/TB516/mm3d-randomizer-tracker/releases) page:

- **Linux:** the `.flatpak` file. Install it with `flatpak install --user <file>`.
- **Windows:** the `-portable.exe` file. It runs without installing. Windows may warn that it's from an unknown publisher; choose "More info", then "Run anyway".

## Requirements

For Majora's Mask 3D:

- Azahar with the RPC server turned on in its settings. While it's on, other devices on your network can reach the emulator, so turn it off when you're done playing.
- A seed from MM3D Randomizer v1.5.1.

For Majora's Mask: Recompiled, MMRecompRando v0.9.5a:

- Solo: pick the seed's `AP_<seed>_solo.zip` from the game's `saves/mm_recomp_rando` folder. The tracker follows the save file next to it, which the game updates on every check.
- Multiworld: enter the room's server address and your slot name, plus its password if it has one. The tracker joins as a tracker, so it doesn't take your slot from the game.

## Good to know

- Copying a file on the game's file select screen only copies the game's save, not the randomizer's record of which checks you've done. A copied file starts with no checks done, in the tracker and in the randomizer itself, so play on the original file.
