
import { useEffect, useMemo, useRef, useState } from "react";

import {
  Home, Search, Library, Heart, Plus, Compass, Play, Pause,
  SkipBack, SkipForward, Volume2, Music2, Upload, ListMusic,
  X, Trash2, Repeat, Shuffle, ImagePlus, Clock3, ListPlus,
  Disc3, UserRound, ArrowUpDown, Pencil, BarChart3,
  Headphones, TrendingUp, CalendarDays, Sparkles, Radio,
  Clock
} from "lucide-react";

import "./App.css";

import {
  saveAudioFile,
  getAudioFile,
  deleteAudioFile,
  saveSongArtwork,
  getSongArtwork
} from "./musicStorage";

// =========================================
// HELPERS
// =========================================

function formatTime(value) {
  if (!Number.isFinite(value) || value < 0) return "0:00";

  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60);

  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function formatDuration(seconds) {
  const number = Number(seconds);
  const safeSeconds = Number.isFinite(number)
    ? Math.max(0, Math.floor(number))
    : 0;

  if (safeSeconds < 60) return `${safeSeconds} sec`;

  const minutes = Math.floor(safeSeconds / 60);
  const hours = Math.floor(minutes / 60);

  if (hours > 0) return `${hours}h ${minutes % 60}m`;

  return `${minutes} min`;
}

function loadSavedData(key, fallback) {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) : fallback;
  } catch (error) {
    console.error("Jusic storage error:", error);
    return fallback;
  }
}

function getDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

// =========================================
// MAIN APP
// =========================================

function App() {
  const [songs, setSongs] = useState(() =>
    loadSavedData("jusic-songs", []).map((song) => ({
      ...song,
      artist: song.artist || "Local Music",
      album: song.album || "Unknown Album",
      dateAdded: song.dateAdded || 0,
      url: null,
      artworkUrl: null
    }))
  );

  const [currentSongId, setCurrentSongId] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showNowPlaying, setShowNowPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState("off");
  const [searchQuery, setSearchQuery] = useState("");

  // ONLINE MUSIC
  const [onlineResults, setOnlineResults] = useState([]);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineError, setOnlineError] = useState("");
  const [onlineSong, setOnlineSong] = useState(null);

  const [onlineTrackLibrary, setOnlineTrackLibrary] = useState(() =>
    loadSavedData("jusic-online-tracks", [])
  );

  const [favorites, setFavorites] = useState(() =>
    loadSavedData("jusic-favorites", [])
  );

  const [playlists, setPlaylists] = useState(() =>
    loadSavedData("jusic-playlists", [])
  );

  const [playQueue, setPlayQueue] = useState(() =>
    loadSavedData("jusic-queue", [])
  );

  const [recentlyPlayed, setRecentlyPlayed] = useState(() =>
    loadSavedData("jusic-recently-played", [])
  );

  const [playbackProgress, setPlaybackProgress] = useState(() =>
    loadSavedData("jusic-playback-progress", {})
  );

  // ANALYTICS
  const [playCounts, setPlayCounts] = useState(() =>
    loadSavedData("jusic-play-counts", {})
  );

  const [listeningSeconds, setListeningSeconds] = useState(() =>
    loadSavedData("jusic-listening-seconds", 0)
  );

  const [dailyActivity, setDailyActivity] = useState(() =>
    loadSavedData("jusic-daily-activity", {})
  );

  const [libraryView, setLibraryView] = useState("dashboard");
  const [activePlaylistId, setActivePlaylistId] = useState(null);

  const [sortBy, setSortBy] = useState("recent");
  const [selectedArtist, setSelectedArtist] = useState(null);
  const [selectedAlbum, setSelectedAlbum] = useState(null);

  // RECOMMENDATIONS
  const [recommendationMode, setRecommendationMode] =
    useState("personalized");

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.7);

  const audioRef = useRef(null);
  const fileInputRef = useRef(null);
  const artworkInputRef = useRef(null);
  const selectedArtworkSongRef = useRef(null);
  const previousVolumeRef = useRef(0.7);
  const pendingSeekRef = useRef(null);
  const lastProgressSaveRef = useRef(0);
  const previousAudioTimeRef = useRef(null);

  // =========================================
  // COMBINED ONLINE MUSIC SEARCH
  // =========================================

  useEffect(() => {
    const query = searchQuery.trim();

    if (query.length < 2) {
      setOnlineResults([]);
      setOnlineError("");
      setOnlineLoading(false);
      return;
    }

    let cancelled = false;

    const timer = setTimeout(async () => {
      setOnlineLoading(true);
      setOnlineError("");

      try {
        const response = await fetch(
          "http://localhost:3000/api/search?q=" +
          encodeURIComponent(query)
        );

        const result = await response.json();

        if (!response.ok || result.success === false) {
          throw new Error(
            result.message || result.error || "Combined search failed."
          );
        }

        const tracks = Array.isArray(result.tracks)
          ? result.tracks
          : [];

        if (!cancelled) {
          setOnlineResults(tracks);
        }
      } catch (error) {
        if (!cancelled) {
          setOnlineResults([]);
          setOnlineError(
            "Unable to search online music. Check that your Jusic backend is running."
          );

          console.error("Combined music search error:", error);
        }
      } finally {
        if (!cancelled) {
          setOnlineLoading(false);
        }
      }
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  // =========================================
  // RESTORE MUSIC AND ARTWORK
  // =========================================

  useEffect(() => {
    let cancelled = false;

    async function restoreMusic() {
      try {
        const savedSongs = loadSavedData("jusic-songs", []);

        const restoredSongs = await Promise.all(
          savedSongs.map(async (song) => {
            const file = await getAudioFile(song.id);
            const artwork = await getSongArtwork(song.id);

            if (!file) return null;

            return {
              ...song,
              artist: song.artist || "Local Music",
              album: song.album || "Unknown Album",
              dateAdded: song.dateAdded || 0,
              url: URL.createObjectURL(file),
              artworkUrl: artwork
                ? URL.createObjectURL(artwork)
                : null
            };
          })
        );

        if (cancelled) {
          restoredSongs.forEach((song) => {
            if (song && song.url) URL.revokeObjectURL(song.url);
            if (song && song.artworkUrl) {
              URL.revokeObjectURL(song.artworkUrl);
            }
          });
          return;
        }

        const validSongs = restoredSongs.filter(Boolean);
        const validIds = new Set(validSongs.map((song) => song.id));
        const savedOnlineTracks = loadSavedData(
          "jusic-online-tracks",
          []
        );
        const onlineIds = new Set(
          savedOnlineTracks.map((track) => track.id)
        );

        setSongs(validSongs);

        setPlayQueue((previous) =>
          previous.filter((id) => validIds.has(id) || onlineIds.has(id))
        );

        setRecentlyPlayed((previous) =>
          previous.filter((id) => validIds.has(id) || onlineIds.has(id))
        );
      } catch (error) {
        console.error("Could not restore music:", error);
      }
    }

    restoreMusic();

    return () => {
      cancelled = true;
    };
  }, []);

  // =========================================
  // SAVE DATA
  // =========================================

  useEffect(() => {
    const songsToSave = songs.map((song) => ({
      id: song.id,
      title: song.title,
      artist: song.artist,
      album: song.album,
      fileName: song.fileName,
      dateAdded: song.dateAdded
    }));

    try {
      localStorage.setItem("jusic-songs", JSON.stringify(songsToSave));
    } catch (error) {
      console.error("Could not save songs:", error);
    }
  }, [songs]);

  useEffect(() => {
    localStorage.setItem("jusic-favorites", JSON.stringify(favorites));
  }, [favorites]);

  useEffect(() => {
    localStorage.setItem("jusic-playlists", JSON.stringify(playlists));
  }, [playlists]);

  useEffect(() => {
    localStorage.setItem("jusic-queue", JSON.stringify(playQueue));
  }, [playQueue]);

  useEffect(() => {
    localStorage.setItem(
      "jusic-recently-played",
      JSON.stringify(recentlyPlayed)
    );
  }, [recentlyPlayed]);

  useEffect(() => {
    try {
      localStorage.setItem(
        "jusic-playback-progress",
        JSON.stringify(playbackProgress)
      );

      localStorage.setItem(
        "jusic-play-counts",
        JSON.stringify(playCounts)
      );

      localStorage.setItem(
        "jusic-listening-seconds",
        JSON.stringify(listeningSeconds)
      );

      localStorage.setItem(
        "jusic-daily-activity",
        JSON.stringify(dailyActivity)
      );
    } catch (error) {
      console.error("Could not save analytics:", error);
    }
  }, [playbackProgress, playCounts, listeningSeconds, dailyActivity]);

  useEffect(() => {
    try {
      localStorage.setItem(
        "jusic-online-tracks",
        JSON.stringify(onlineTrackLibrary)
      );
    } catch (error) {
      console.error("Could not save online tracks:", error);
    }
  }, [onlineTrackLibrary]);

  // =========================================
  // CURRENT SONG AND COLLECTIONS
  // =========================================

  const currentSong =
    songs.find((song) => song.id === currentSongId) ||
    (
      onlineSong && onlineSong.id === currentSongId
        ? onlineSong
        : null
    );

  const activePlaylist =
    playlists.find((playlist) => playlist.id === activePlaylistId) || null;

  const queuedSongs = useMemo(() =>
    playQueue
      .map((id) =>
        songs.find((song) => song.id === id) ||
        onlineTrackLibrary.find((song) => song.id === id)
      )
      .filter(Boolean),
  [playQueue, songs, onlineTrackLibrary]);

  const recentSongs = useMemo(() =>
    recentlyPlayed
      .map((id) =>
        songs.find((song) => song.id === id) ||
        onlineTrackLibrary.find((song) => song.id === id)
      )
      .filter(Boolean),
  [recentlyPlayed, songs, onlineTrackLibrary]);

  const artists = useMemo(() => {
    return [...new Set(
      songs.map((song) => song.artist || "Unknown Artist")
    )].sort((a, b) => a.localeCompare(b));
  }, [songs]);

  const albums = useMemo(() => {
    const albumMap = new Map();

    songs.forEach((song) => {
      const artist = song.artist || "Unknown Artist";
      const album = song.album || "Unknown Album";
      const key = `${artist}|||${album}`;

      if (!albumMap.has(key)) {
        albumMap.set(key, {
          key,
          artist,
          album,
          songIds: []
        });
      }

      albumMap.get(key).songIds.push(song.id);
    });

    return [...albumMap.values()].sort((a, b) =>
      a.album.localeCompare(b.album)
    );
  }, [songs]);

  // =========================================
  // DASHBOARD STATISTICS
  // =========================================

  const totalPlays = Object.values(playCounts).reduce(
    (total, count) => total + Number(count || 0),
    0
  );

  const topPlayedSongs = useMemo(() => {
    return songs
      .map((song) => ({
        ...song,
        playCount: Number(playCounts[song.id] || 0)
      }))
      .filter((song) => song.playCount > 0)
      .sort((a, b) => b.playCount - a.playCount)
      .slice(0, 5);
  }, [songs, playCounts]);

  const weeklyActivity = useMemo(() => {
    const days = [];

    for (let i = 6; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);

      const key = getDateKey(date);

      days.push({
        key,
        label: date.toLocaleDateString("en", { weekday: "short" }),
        seconds: Number(dailyActivity[key] || 0)
      });
    }

    return days;
  }, [dailyActivity]);

  const highestDailyActivity = Math.max(
    1,
    ...weeklyActivity.map((day) => day.seconds)
  );

  const totalSongs = songs.length;
  const totalArtists = artists.length;
  const totalAlbums = albums.length;
  const totalPlaylists = playlists.length;

  const averagePlays = totalSongs > 0
    ? (totalPlays / totalSongs).toFixed(1)
    : "0";

  // =========================================
  // SMART RECOMMENDATION ENGINE
  // =========================================

  const recommendedSongs = useMemo(() => {
    if (songs.length === 0) return [];

    const recentArtistScores = {};

    recentlyPlayed.forEach((id, index) => {
      const song = songs.find((item) => item.id === id);

      if (!song) return;

      const artist = song.artist || "Unknown Artist";

      recentArtistScores[artist] =
        (recentArtistScores[artist] || 0) + Math.max(1, 12 - index);
    });

    const favoriteArtistScores = {};

    favorites.forEach((id) => {
      const song = songs.find((item) => item.id === id);

      if (!song) return;

      const artist = song.artist || "Unknown Artist";

      favoriteArtistScores[artist] =
        (favoriteArtistScores[artist] || 0) + 5;
    });

    return songs
      .map((song) => {
        const plays = Number(playCounts[song.id] || 0);
        const favoriteBonus = favorites.includes(song.id) ? 12 : 0;
        const recentBonus = recentlyPlayed.includes(song.id) ? 3 : 0;
        const artist = song.artist || "Unknown Artist";

        const artistBonus =
          Number(recentArtistScores[artist] || 0) +
          Number(favoriteArtistScores[artist] || 0);

        const score =
          plays * 3 +
          favoriteBonus +
          recentBonus +
          artistBonus;

        return { ...song, recommendationScore: score };
      })
      .sort((a, b) => {
        if (b.recommendationScore !== a.recommendationScore) {
          return b.recommendationScore - a.recommendationScore;
        }

        return (b.dateAdded || 0) - (a.dateAdded || 0);
      })
      .slice(0, 12);
  }, [songs, playCounts, favorites, recentlyPlayed]);

  const recentlyAddedSongs = useMemo(() => {
    return [...songs]
      .sort((a, b) => (b.dateAdded || 0) - (a.dateAdded || 0))
      .slice(0, 8);
  }, [songs]);

  const mostPlayedSongs = useMemo(() => {
    return [...songs]
      .map((song) => ({
        ...song,
        playCount: Number(playCounts[song.id] || 0)
      }))
      .sort((a, b) => {
        if (b.playCount !== a.playCount) {
          return b.playCount - a.playCount;
        }

        return (b.dateAdded || 0) - (a.dateAdded || 0);
      })
      .slice(0, 8);
  }, [songs, playCounts]);

  const discoveredArtists = useMemo(() => {
    const artistStats = {};

    songs.forEach((song) => {
      const artist = song.artist || "Unknown Artist";

      if (!artistStats[artist]) {
        artistStats[artist] = {
          name: artist,
          songCount: 0,
          plays: 0,
          coverSong: song
        };
      }

      artistStats[artist].songCount += 1;
      artistStats[artist].plays += Number(playCounts[song.id] || 0);

      if (
        !artistStats[artist].coverSong.artworkUrl &&
        song.artworkUrl
      ) {
        artistStats[artist].coverSong = song;
      }
    });

    return Object.values(artistStats)
      .sort((a, b) => {
        if (b.plays !== a.plays) return b.plays - a.plays;
        return b.songCount - a.songCount;
      })
      .slice(0, 8);
  }, [songs, playCounts]);

  const similarSongs = useMemo(() => {
    if (!currentSong) return [];

    return songs
      .filter((song) => song.id !== currentSong.id)
      .map((song) => {
        let score = 0;

        if (song.artist === currentSong.artist) score += 5;
        if (song.album === currentSong.album) score += 3;
        if (favorites.includes(song.id)) score += 1;

        return { ...song, similarityScore: score };
      })
      .filter((song) => song.similarityScore > 0)
      .sort((a, b) => b.similarityScore - a.similarityScore)
      .slice(0, 8);
  }, [songs, currentSong, favorites]);

  const personalizedMix = useMemo(() => {
    if (songs.length === 0) return [];

    const played = [...songs].sort((a, b) => {
      const scoreA =
        Number(playCounts[a.id] || 0) +
        (favorites.includes(a.id) ? 3 : 0);

      const scoreB =
        Number(playCounts[b.id] || 0) +
        (favorites.includes(b.id) ? 3 : 0);

      return scoreB - scoreA;
    });

    const unplayed = played.filter(
      (song) => Number(playCounts[song.id] || 0) === 0
    );

    const playedSongs = played.filter(
      (song) => Number(playCounts[song.id] || 0) > 0
    );

    return [...playedSongs.slice(0, 4), ...unplayed.slice(0, 4)]
      .slice(0, 8);
  }, [songs, playCounts, favorites]);

  // =========================================
  // FILTER AND SORT MUSIC
  // =========================================

  const visibleSongs = useMemo(() => {
    let result = libraryView === "favorites" ||
      libraryView === "playlist"
      ? [...songs, ...onlineTrackLibrary]
      : [...songs];

    if (libraryView === "favorites") {
      result = result.filter((song) => favorites.includes(song.id));
    }

    if (libraryView === "playlist" && activePlaylistId !== null) {
      const playlist = playlists.find(
        (item) => item.id === activePlaylistId
      );

      const ids = playlist ? playlist.songIds : [];
      result = result.filter((song) => ids.includes(song.id));
    }

    if (libraryView === "recent") result = [...recentSongs];
    if (libraryView === "queue") result = [...queuedSongs];

    if (libraryView === "artist" && selectedArtist) {
      result = result.filter((song) => song.artist === selectedArtist);
    }

    if (libraryView === "album" && selectedAlbum) {
      result = result.filter(
        (song) => `${song.artist}|||${song.album}` === selectedAlbum
      );
    }

    if (libraryView === "recommendations") {
      result = [...recommendedSongs];
    }

    const query = searchQuery.trim().toLowerCase();

    if (query) {
      result = result.filter((song) =>
        `${song.title} ${song.artist} ${song.album}`
          .toLowerCase()
          .includes(query)
      );
    }

    if (sortBy === "title") {
      result.sort((a, b) => a.title.localeCompare(b.title));
    }

    if (sortBy === "artist") {
      result.sort((a, b) => a.artist.localeCompare(b.artist));
    }

    if (sortBy === "recent") {
      result.sort((a, b) => (b.dateAdded || 0) - (a.dateAdded || 0));
    }

    if (sortBy === "album") {
      result.sort((a, b) => a.album.localeCompare(b.album));
    }

    return result;
  }, [
    songs, onlineTrackLibrary, favorites, playlists, libraryView,
    activePlaylistId, selectedArtist, selectedAlbum, searchQuery,
    sortBy, recentSongs, queuedSongs, recommendedSongs
  ]);

  const activeAlbum = albums.find(
    (album) => album.key === selectedAlbum
  );

  const sectionTitle =
    libraryView === "favorites" ? "Favourite songs" :
    libraryView === "playlist" ? (activePlaylist ? activePlaylist.name : "Playlist") :
    libraryView === "recent" ? "Recently played" :
    libraryView === "queue" ? "Your queue" :
    libraryView === "artist" ? selectedArtist || "Artist" :
    libraryView === "album" ? (activeAlbum ? activeAlbum.album : "Album") :
    libraryView === "recommendations" ? "Recommended for you" :
    "Your music";

  // =========================================
  // VOLUME AND PLAYBACK
  // =========================================

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
    if (volume > 0) previousVolumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    const audio = audioRef.current;

    if (!audio || !currentSong) {
      if (audio) audio.pause();
      return;
    }

    if (isPlaying) {
      const promise = audio.play();

      if (promise && typeof promise.catch === "function") {
        promise.catch((error) => {
          console.error("Playback error:", error);
          setIsPlaying(false);
        });
      }
    } else {
      audio.pause();
    }
  }, [currentSongId, currentSong, isPlaying]);

  // =========================================
  // IMPORT MUSIC
  // =========================================

  async function handleUpload(event) {
    const input = event.target;
    const selectedFiles = Array.from(input.files || []);

    const extensions = [
      ".mp3", ".wav", ".ogg", ".m4a",
      ".aac", ".flac", ".wma", ".opus"
    ];

    const audioFiles = selectedFiles.filter((file) => {
      const extension = file.name.toLowerCase().slice(
        file.name.lastIndexOf(".")
      );

      return file.type.startsWith("audio/") ||
        extensions.includes(extension);
    });

    if (audioFiles.length === 0) {
      alert("No supported audio files were selected.");
      input.value = "";
      return;
    }

    try {
      const existingNames = new Set(
        songs.map((song) =>
          String(song.fileName || "").trim().toLowerCase()
        )
      );

      const importedSongs = [];
      let duplicateCount = 0;

      for (const file of audioFiles) {
        const fileName = file.name.trim().toLowerCase();

        if (existingNames.has(fileName)) {
          duplicateCount++;
          continue;
        }

        const id = crypto.randomUUID();
        await saveAudioFile(id, file);

        importedSongs.push({
          id,
          title: file.name.replace(/\.[^/.]+$/, ""),
          artist: "Local Music",
          album: "Unknown Album",
          dateAdded: Date.now(),
          url: URL.createObjectURL(file),
          fileName: file.name,
          artworkUrl: null
        });

        existingNames.add(fileName);
      }

      setSongs((previous) => [...previous, ...importedSongs]);

      if (duplicateCount > 0) {
        alert(`${duplicateCount} duplicate song(s) were skipped.`);
      }
    } catch (error) {
      console.error("Music import failed:", error);
      alert("Unable to import your music.");
    }

    input.value = "";
  }

  // =========================================
  // EDIT SONG DETAILS
  // =========================================

  function editSongDetails(songId) {
    const song = songs.find((item) => item.id === songId);
    if (!song) return;

    const title = window.prompt("Song title:", song.title);
    if (title === null) return;

    const artist = window.prompt("Artist name:", song.artist);
    if (artist === null) return;

    const album = window.prompt("Album name:", song.album);
    if (album === null) return;

    if (!title.trim() || !artist.trim() || !album.trim()) {
      alert("Song title, artist and album cannot be empty.");
      return;
    }

    setSongs((previous) =>
      previous.map((item) =>
        item.id === songId
          ? {
              ...item,
              title: title.trim(),
              artist: artist.trim(),
              album: album.trim()
            }
          : item
      )
    );
  }

  // =========================================
  // ALBUM ARTWORK
  // =========================================

  function chooseArtwork(songId) {
    selectedArtworkSongRef.current = songId;

    if (artworkInputRef.current) {
      artworkInputRef.current.value = "";
      artworkInputRef.current.click();
    }
  }

  async function handleArtworkUpload(event) {
    const file = event.target.files && event.target.files[0];
    const songId = selectedArtworkSongRef.current;

    if (!file || !songId) return;

    if (!file.type.startsWith("image/")) {
      alert("Please select an image file.");
      event.target.value = "";
      return;
    }

    try {
      await saveSongArtwork(songId, file);

      const artworkUrl = URL.createObjectURL(file);

      setSongs((previous) =>
        previous.map((song) => {
          if (song.id !== songId) return song;

          if (song.artworkUrl) URL.revokeObjectURL(song.artworkUrl);

          return { ...song, artworkUrl };
        })
      );
    } catch (error) {
      console.error("Artwork upload failed:", error);
      alert("Could not save album artwork.");
    }

    event.target.value = "";
    selectedArtworkSongRef.current = null;
  }

  // =========================================
  // PLAYBACK PROGRESS
  // =========================================

  function saveCurrentProgress() {
    const audio = audioRef.current;
    if (!currentSongId || !audio) return;

    const position = audio.currentTime;
    if (!Number.isFinite(position)) return;

    setPlaybackProgress((previous) => ({
      ...previous,
      [currentSongId]: position
    }));
  }

  // =========================================
  // RECENTLY PLAYED
  // =========================================

  function recordRecentlyPlayed(songId) {
    setRecentlyPlayed((previous) => [
      songId,
      ...previous.filter((id) => id !== songId)
    ].slice(0, 50));
  }

  // =========================================
  // PLAY LOCAL SONG
  // =========================================

  function playSong(songId) {
    const song = songs.find((item) => item.id === songId);

    if (!song || !song.url) {
      alert("Please import this audio file again.");
      return;
    }

    const savedPosition = playbackProgress[songId] || 0;

    pendingSeekRef.current = savedPosition;
    previousAudioTimeRef.current = null;

    setOnlineSong(null);
    setCurrentSongId(songId);
    setCurrentTime(savedPosition);
    setDuration(0);
    setIsPlaying(true);

    recordRecentlyPlayed(songId);

    setPlayCounts((previous) => ({
      ...previous,
      [songId]: Number(previous[songId] || 0) + 1
    }));
  }

  // =========================================
  // ONLINE TRACK MANAGEMENT
  // =========================================

  function rememberOnlineTrack(track) {
    if (!track) return null;

    const source = track.source || "Online Music";

    const onlineTrack = {
      id: track.id || `${source}:${track.providerId}`,
      providerId: track.providerId || track.id,
      title: track.title || "Unknown Track",
      artist: track.artist || "Unknown Artist",
      album: track.album || source,
      duration: Number(track.duration) || 0,
      artworkUrl: track.artwork || track.artworkUrl || null,
      url:
        track.streamable && track.streamUrl
          ? track.streamUrl
          : track.previewUrl || track.url || null,
      source,
      fileName: track.title || "Online Track",
      playbackType: track.playbackType || (
        track.streamable && track.streamUrl ? "stream" : "preview"
      )
    };

    setOnlineTrackLibrary((previous) => {
      const exists = previous.some(
        (item) => item.id === onlineTrack.id
      );

      if (exists) {
        return previous.map((item) =>
          item.id === onlineTrack.id ? onlineTrack : item
        );
      }

      return [...previous, onlineTrack];
    });

    return onlineTrack;
  }

  // =========================================
  // PLAY ANY TRACK
  // =========================================

  function playAnyTrack(songId, providedTrack = null) {
    const localTrack = songs.find((song) => song.id === songId);

    if (localTrack) {
      playSong(songId);
      return;
    }

    const onlineTrack = providedTrack ||
      onlineTrackLibrary.find((song) => song.id === songId);

    if (!onlineTrack || !onlineTrack.url) {
      alert(
        "This online track no longer has a playable audio URL. Search for it again."
      );
      return;
    }

    setOnlineSong(onlineTrack);
    setCurrentSongId(onlineTrack.id);

    pendingSeekRef.current = null;
    previousAudioTimeRef.current = null;

    setCurrentTime(0);
    setDuration(onlineTrack.duration || 0);
    setIsPlaying(true);
    setShowNowPlaying(false);

    recordRecentlyPlayed(onlineTrack.id);

    setPlayCounts((previous) => ({
      ...previous,
      [onlineTrack.id]: Number(previous[onlineTrack.id] || 0) + 1
    }));
  }

  // =========================================
  // PLAY ONLINE SEARCH RESULT
  // =========================================

  function playOnlineSong(track) {
    const onlineTrack = rememberOnlineTrack(track);

    if (!onlineTrack || !onlineTrack.url) {
      alert("This track has no playable audio available.");
      return;
    }

    playAnyTrack(onlineTrack.id, onlineTrack);
  }

  // =========================================
  // ONLINE QUEUE
  // =========================================

  function addOnlineToQueue(track) {
    const onlineTrack = rememberOnlineTrack(track);

    if (!onlineTrack || !onlineTrack.url) {
      alert("This track cannot be added because no playable audio is available.");
      return;
    }

    setPlayQueue((previous) => [
      ...previous.filter((id) => id !== onlineTrack.id),
      onlineTrack.id
    ]);
  }

  function addOnlineToPlayNext(track) {
    const onlineTrack = rememberOnlineTrack(track);

    if (!onlineTrack || !onlineTrack.url) {
      alert("This track cannot be played.");
      return;
    }

    setPlayQueue((previous) => [
      onlineTrack.id,
      ...previous.filter((id) => id !== onlineTrack.id)
    ]);
  }

  // =========================================
  // PLAY / PAUSE
  // =========================================

  function togglePlay() {
    if (!currentSong) {
      if (songs.length > 0) {
        playSong(songs[0].id);
      } else if (onlineResults.length > 0) {
        const playable = onlineResults.find((track) =>
          (track.streamable && track.streamUrl) || track.previewUrl
        );

        if (playable) {
          playOnlineSong(playable);
        } else if (fileInputRef.current) {
          fileInputRef.current.click();
        }
      } else if (fileInputRef.current) {
        fileInputRef.current.click();
      }

      return;
    }

    setIsPlaying((playing) => !playing);
  }

  // =========================================
  // QUEUE
  // =========================================

  function addToQueue(songId) {
    const exists =
      songs.some((song) => song.id === songId) ||
      onlineTrackLibrary.some((song) => song.id === songId);

    if (!exists) return;

    setPlayQueue((previous) => [
      ...previous.filter((id) => id !== songId),
      songId
    ]);
  }

  function addToPlayNext(songId) {
    const exists =
      songs.some((song) => song.id === songId) ||
      onlineTrackLibrary.some((song) => song.id === songId);

    if (!exists) return;

    setPlayQueue((previous) => [
      songId,
      ...previous.filter((id) => id !== songId)
    ]);
  }

  function removeFromQueue(songId) {
    setPlayQueue((previous) =>
      previous.filter((id) => id !== songId)
    );
  }

  function clearQueue() {
    setPlayQueue([]);
  }

  // =========================================
  // NEXT AND PREVIOUS
  // =========================================

  function playNextSong() {
    // Queue always takes priority.
    if (playQueue.length > 0) {
      const nextId = playQueue[0];

      const nextTrack =
        songs.find((song) => song.id === nextId) ||
        onlineTrackLibrary.find((song) => song.id === nextId);

      setPlayQueue((previous) => previous.slice(1));

      if (nextTrack) {
        playAnyTrack(nextId, nextTrack);
      }

      return;
    }

    const currentIsOnline = onlineTrackLibrary.some(
      (song) => song.id === currentSongId
    );

    // Online playback continues through online search results.
    if (currentIsOnline) {
      const playableResults = onlineResults.filter((track) =>
        (track.streamable && track.streamUrl) || track.previewUrl
      );

      const index = playableResults.findIndex(
        (track) => track.id === currentSongId
      );

      if (shuffle && playableResults.length > 1) {
        const others = playableResults.filter(
          (track) => track.id !== currentSongId
        );

        const randomTrack = others[
          Math.floor(Math.random() * others.length)
        ];

        if (randomTrack) {
          playOnlineSong(randomTrack);
          return;
        }
      }

      if (index >= 0 && index < playableResults.length - 1) {
        playOnlineSong(playableResults[index + 1]);
        return;
      }

      if (repeatMode === "all" && playableResults.length > 0) {
        playOnlineSong(playableResults[0]);
        return;
      }

      setIsPlaying(false);
      return;
    }

    if (songs.length === 0) {
      setIsPlaying(false);
      return;
    }

    if (shuffle && songs.length > 1) {
      const others = songs.filter(
        (song) => song.id !== currentSongId
      );

      const randomSong = others[
        Math.floor(Math.random() * others.length)
      ];

      if (randomSong) {
        playSong(randomSong.id);
        return;
      }
    }

    const index = songs.findIndex(
      (song) => song.id === currentSongId
    );

    if (index < 0) {
      playSong(songs[0].id);
      return;
    }

    if (index === songs.length - 1 && repeatMode === "off") {
      setIsPlaying(false);
      return;
    }

    const nextIndex = index === songs.length - 1
      ? 0
      : index + 1;

    playSong(songs[nextIndex].id);
  }

  function playPreviousSong() {
    if (
      audioRef.current &&
      audioRef.current.currentTime > 3
    ) {
      audioRef.current.currentTime = 0;
      setCurrentTime(0);
      return;
    }

    const currentIsOnline = onlineTrackLibrary.some(
      (song) => song.id === currentSongId
    );

    if (currentIsOnline) {
      const playableResults = onlineResults.filter((track) =>
        (track.streamable && track.streamUrl) || track.previewUrl
      );

      const index = playableResults.findIndex(
        (track) => track.id === currentSongId
      );

      if (index > 0) {
        playOnlineSong(playableResults[index - 1]);
        return;
      }

      if (repeatMode === "all" && playableResults.length > 0) {
        playOnlineSong(playableResults[playableResults.length - 1]);
        return;
      }

      if (playableResults.length > 0 && index === 0) {
        audioRef.current.currentTime = 0;
        setCurrentTime(0);
        return;
      }
    }

    if (songs.length === 0) return;

    const index = songs.findIndex(
      (song) => song.id === currentSongId
    );

    const previousIndex = index <= 0
      ? songs.length - 1
      : index - 1;

    playSong(songs[previousIndex].id);
  }

  function handleSeek(event) {
    const nextTime = Number(event.target.value);

    if (audioRef.current && Number.isFinite(nextTime)) {
      audioRef.current.currentTime = nextTime;
      setCurrentTime(nextTime);

      setPlaybackProgress((previous) => ({
        ...previous,
        [currentSongId]: nextTime
      }));
    }
  }

  function cycleRepeatMode() {
    setRepeatMode((previous) =>
      previous === "off" ? "all" :
      previous === "all" ? "one" : "off"
    );
  }

  // =========================================
  // FAVOURITES AND PLAYLISTS
  // =========================================

  function toggleFavorite(songId) {
    setFavorites((previous) =>
      previous.includes(songId)
        ? previous.filter((id) => id !== songId)
        : [...previous, songId]
    );
  }

  function createPlaylist() {
    const enteredName = window.prompt("Enter a playlist name:");
    const name = enteredName ? enteredName.trim() : "";

    if (!name) return;

    const playlist = {
      id: crypto.randomUUID(),
      name,
      songIds: []
    };

    setPlaylists((previous) => [...previous, playlist]);
    showPlaylist(playlist.id);
  }

  function addToPlaylist(playlistId, songId) {
    setPlaylists((previous) =>
      previous.map((playlist) => {
        if (playlist.id !== playlistId) return playlist;
        if (playlist.songIds.includes(songId)) return playlist;

        return {
          ...playlist,
          songIds: [...playlist.songIds, songId]
        };
      })
    );
  }

  function deletePlaylist(playlistId) {
    const playlist = playlists.find(
      (item) => item.id === playlistId
    );

    if (!playlist) return;

    if (!window.confirm(`Delete playlist "${playlist.name}"?`)) return;

    setPlaylists((previous) =>
      previous.filter((item) => item.id !== playlistId)
    );

    if (activePlaylistId === playlistId) showAllSongs();
  }

  // =========================================
  // DELETE SONG
  // =========================================

  async function deleteSong(songId) {
    const song = songs.find((item) => item.id === songId);
    if (!song) return;

    if (!window.confirm(`Permanently delete "${song.title}"?`)) return;

    try {
      await deleteAudioFile(songId);

      if (song.url) URL.revokeObjectURL(song.url);
      if (song.artworkUrl) URL.revokeObjectURL(song.artworkUrl);

      setSongs((previous) =>
        previous.filter((item) => item.id !== songId)
      );

      setFavorites((previous) =>
        previous.filter((id) => id !== songId)
      );

      setPlaylists((previous) =>
        previous.map((playlist) => ({
          ...playlist,
          songIds: playlist.songIds.filter((id) => id !== songId)
        }))
      );

      setPlayQueue((previous) =>
        previous.filter((id) => id !== songId)
      );

      setRecentlyPlayed((previous) =>
        previous.filter((id) => id !== songId)
      );

      setPlaybackProgress((previous) => {
        const updated = { ...previous };
        delete updated[songId];
        return updated;
      });

      setPlayCounts((previous) => {
        const updated = { ...previous };
        delete updated[songId];
        return updated;
      });

      if (currentSongId === songId) {
        if (audioRef.current) {
          audioRef.current.pause();
          audioRef.current.removeAttribute("src");
          audioRef.current.load();
        }

        setCurrentSongId(null);
        setIsPlaying(false);
        setCurrentTime(0);
        setDuration(0);
      }
    } catch (error) {
      console.error("Could not delete song:", error);
      alert("Unable to delete this song.");
    }
  }

  // =========================================
  // CLEAR LIBRARY
  // =========================================

  async function clearMusicLibrary() {
    const confirmed = window.confirm(
      "Permanently delete all local music, artwork, favourites, playlists and queue?"
    );

    if (!confirmed) return;

    try {
      await Promise.all(
        songs.map((song) => deleteAudioFile(song.id))
      );

      songs.forEach((song) => {
        if (song.url) URL.revokeObjectURL(song.url);
        if (song.artworkUrl) URL.revokeObjectURL(song.artworkUrl);
      });

      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute("src");
        audioRef.current.load();
      }

      setSongs([]);
      setOnlineSong(null);
      setCurrentSongId(null);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      setFavorites([]);
      setPlaylists([]);
      setPlayQueue([]);
      setRecentlyPlayed([]);
      setPlaybackProgress({});
      setPlayCounts({});
      setListeningSeconds(0);
      setDailyActivity({});
      setLibraryView("dashboard");
      setActivePlaylistId(null);
      setSelectedArtist(null);
      setSelectedAlbum(null);
      setShowNowPlaying(false);
      pendingSeekRef.current = null;
      previousAudioTimeRef.current = null;
    } catch (error) {
      console.error("Could not clear library:", error);
      alert("Unable to clear the library.");
    }
  }

  // =========================================
  // NAVIGATION
  // =========================================

  function showDashboard() {
    setLibraryView("dashboard");
    setActivePlaylistId(null);
    setSelectedArtist(null);
    setSelectedAlbum(null);
    setSearchQuery("");
  }

  function showAllSongs() {
    setLibraryView("all");
    setActivePlaylistId(null);
    setSelectedArtist(null);
    setSelectedAlbum(null);
    setSearchQuery("");
  }

  function showFavorites() {
    setLibraryView("favorites");
    setActivePlaylistId(null);
    setSelectedArtist(null);
    setSelectedAlbum(null);
    setSearchQuery("");
  }

  function showPlaylist(id) {
    setLibraryView("playlist");
    setActivePlaylistId(id);
    setSelectedArtist(null);
    setSelectedAlbum(null);
    setSearchQuery("");
  }

  function showRecentlyPlayed() {
    setLibraryView("recent");
    setActivePlaylistId(null);
    setSelectedArtist(null);
    setSelectedAlbum(null);
    setSearchQuery("");
  }

  function showQueue() {
    setLibraryView("queue");
    setActivePlaylistId(null);
    setSelectedArtist(null);
    setSelectedAlbum(null);
    setSearchQuery("");
  }

  function showArtist(artist) {
    setLibraryView("artist");
    setSelectedArtist(artist);
    setSelectedAlbum(null);
    setActivePlaylistId(null);
    setSearchQuery("");
  }

  function showAlbum(albumKey) {
    setLibraryView("album");
    setSelectedAlbum(albumKey);
    setSelectedArtist(null);
    setActivePlaylistId(null);
    setSearchQuery("");
  }

  function showRecommendations() {
    setLibraryView("recommendations");
    setActivePlaylistId(null);
    setSelectedArtist(null);
    setSelectedAlbum(null);
    setSearchQuery("");
  }

  function focusSearch() {
    const input = document.querySelector(".search-container input");
    if (input) input.focus();
  }

  // =========================================
  // KEYBOARD SHORTCUTS
  // =========================================

  useEffect(() => {
    function handleKeyboard(event) {
      const target = event.target;
      const tag = target && target.tagName ? target.tagName : "";

      const isTyping =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (target && target.isContentEditable);

      if (isTyping || event.altKey || event.metaKey) return;

      if (event.code === "Space") {
        event.preventDefault();
        togglePlay();
        return;
      }

      if (event.key === "ArrowRight") {
        event.preventDefault();

        if (event.ctrlKey) {
          playNextSong();
        } else if (audioRef.current) {
          const next = Math.min(
            audioRef.current.currentTime + 10,
            duration || audioRef.current.duration || 0
          );

          audioRef.current.currentTime = next;
          setCurrentTime(next);
        }

        return;
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();

        if (event.ctrlKey) {
          playPreviousSong();
        } else if (audioRef.current) {
          const next = Math.max(
            audioRef.current.currentTime - 10,
            0
          );

          audioRef.current.currentTime = next;
          setCurrentTime(next);
        }

        return;
      }

      if (event.ctrlKey) return;

      if (event.key.toLowerCase() === "m") {
        if (volume > 0) {
          previousVolumeRef.current = volume;
          setVolume(0);
        } else {
          setVolume(previousVolumeRef.current || 0.7);
        }
      }

      if (event.key.toLowerCase() === "s") {
        setShuffle((previous) => !previous);
      }

      if (event.key.toLowerCase() === "r") {
        cycleRepeatMode();
      }

      if (event.key === "Escape") {
        setShowNowPlaying(false);
      }
    }

    window.addEventListener("keydown", handleKeyboard);

    return () => window.removeEventListener("keydown", handleKeyboard);
  }, [
    currentSongId, duration, isPlaying, songs, shuffle,
    volume, playQueue, playbackProgress, onlineResults,
    onlineTrackLibrary, repeatMode
  ]);

  // =========================================
  // REUSABLE COMPONENTS
  // =========================================

  function AlbumCover({ song, className }) {
    return (
      <div className={className}>
        {song && song.artworkUrl ? (
          <img
            src={song.artworkUrl}
            alt={`${song.title} album artwork`}
            className="album-art-image"
          />
        ) : (
          <Music2 size={45} />
        )}
      </div>
    );
  }

  function SongCard({ song }) {
    const isFavorite = favorites.includes(song.id);

    const isLocalSong = songs.some(
      (item) => item.id === song.id
    );

    return (
      <article className="music-card" key={song.id}>
        <button
          type="button"
          className="cover"
          onClick={() => playAnyTrack(song.id, song)}
          title="Play song"
        >
          <AlbumCover song={song} className="local-cover" />

          <span className="card-play">
            <Play size={20} fill="black" />
          </span>
        </button>

        <h3 title={song.title}>{song.title}</h3>
        <p>{song.artist}</p>
        <p className="song-album-label">{song.album}</p>

        <div className="song-actions">
          <button
            type="button"
            className={isFavorite ? "favorite-active" : ""}
            onClick={() => toggleFavorite(song.id)}
            title="Toggle favourite"
          >
            <Heart
              size={19}
              fill={isFavorite ? "currentColor" : "none"}
            />
          </button>

          {isLocalSong && (
            <>
              <button
                type="button"
                title="Edit song details"
                onClick={() => editSongDetails(song.id)}
              >
                <Pencil size={18} />
              </button>

              <button
                type="button"
                title="Upload album artwork"
                onClick={() => chooseArtwork(song.id)}
              >
                <ImagePlus size={19} />
              </button>
            </>
          )}

          <button
            type="button"
            title="Play next"
            onClick={() => addToPlayNext(song.id)}
          >
            <ListPlus size={19} />
          </button>

          <button
            type="button"
            title="Add to queue"
            onClick={() => addToQueue(song.id)}
          >
            <ListMusic size={19} />
          </button>

          <select
            aria-label={`Add ${song.title} to a playlist`}
            value=""
            onChange={(event) => {
              if (event.target.value) {
                addToPlaylist(event.target.value, song.id);
              }
            }}
          >
            <option value="">Playlist</option>

            {playlists.map((playlist) => (
              <option key={playlist.id} value={playlist.id}>
                {playlist.name}
              </option>
            ))}
          </select>

          {libraryView === "queue" ? (
            <button
              type="button"
              className="delete-song-button"
              title="Remove from queue"
              onClick={() => removeFromQueue(song.id)}
            >
              <X size={18} />
            </button>
          ) : isLocalSong ? (
            <button
              type="button"
              className="delete-song-button"
              title="Delete song"
              onClick={() => deleteSong(song.id)}
            >
              <Trash2 size={18} />
            </button>
          ) : null}
        </div>
      </article>
    );
  }

  // =========================================
  // RECOMMENDATION SECTION
  // =========================================

  function RecommendationSection({
    title,
    description,
    songsToShow,
    icon: Icon,
    emptyMessage,
    sectionClassName = ""
  }) {
    return (
      <section className={`music-section ${sectionClassName}`}>
        <div className="section-heading">
          <div>
            <h2>{title}</h2>
            {description && <p>{description}</p>}
          </div>

          {Icon && <Icon size={23} />}
        </div>

        {songsToShow.length === 0 ? (
          <div className="playlist-empty">
            <Music2 size={35} />
            <p>{emptyMessage || "Import music to see songs here."}</p>
          </div>
        ) : (
          <div className="music-grid">
            {songsToShow.map((song) => (
              <SongCard key={song.id} song={song} />
            ))}
          </div>
        )}
      </section>
    );
  }

  // =========================================
  // DASHBOARD COMPONENT
  // =========================================

  function Dashboard() {
    const statCards = [
      { label: "Total songs", value: totalSongs, icon: Music2 },
      { label: "Artists", value: totalArtists, icon: UserRound },
      { label: "Albums", value: totalAlbums, icon: Disc3 },
      { label: "Playlists", value: totalPlaylists, icon: ListMusic }
    ];

    return (
      <div className="jusic-dashboard">
        <div className="dashboard-welcome">
          <div>
            <p className="greeting">YOUR PERSONAL MUSIC OVERVIEW</p>
            <h1>Your music dashboard.</h1>
            <p>
              Explore your collection and see how your listening habits grow.
            </p>
          </div>

          <div className="dashboard-welcome-icon">
            <BarChart3 size={42} />
          </div>
        </div>

        <div className="dashboard-stat-grid">
          {statCards.map((item) => {
            const Icon = item.icon;

            return (
              <div className="dashboard-stat-card" key={item.label}>
                <div className="dashboard-stat-top">
                  <span>{item.label}</span>
                  <Icon size={21} />
                </div>

                <strong>{item.value.toLocaleString()}</strong>
                <small>In your music library</small>
              </div>
            );
          })}
        </div>

        <div className="dashboard-stat-grid dashboard-secondary-stats">
          <div className="dashboard-stat-card">
            <div className="dashboard-stat-top">
              <span>Total plays</span>
              <Headphones size={21} />
            </div>

            <strong>{totalPlays.toLocaleString()}</strong>
            <small>Times you started a song</small>
          </div>

          <div className="dashboard-stat-card">
            <div className="dashboard-stat-top">
              <span>Listening time</span>
              <Clock3 size={21} />
            </div>

            <strong>{formatDuration(listeningSeconds)}</strong>
            <small>Tracked while music plays</small>
          </div>

          <div className="dashboard-stat-card">
            <div className="dashboard-stat-top">
              <span>Average plays</span>
              <TrendingUp size={21} />
            </div>

            <strong>{averagePlays}</strong>
            <small>Plays per song in your library</small>
          </div>

          <div className="dashboard-stat-card">
            <div className="dashboard-stat-top">
              <span>Favourites</span>
              <Heart size={21} />
            </div>

            <strong>{favorites.length}</strong>
            <small>Songs you have liked</small>
          </div>
        </div>

        <section className="dashboard-panel recommendation-feature">
          <div className="dashboard-panel-heading">
            <div>
              <p>MADE FROM YOUR LISTENING</p>
              <h2>Recommended for you</h2>
            </div>

            <Sparkles size={25} />
          </div>

          <p className="recommendation-description">
            Jusic uses your favourite songs, listening history and play counts
            to suggest music from your own collection.
          </p>

          {recommendedSongs.length === 0 ? (
            <div className="dashboard-empty">
              <Sparkles size={35} />
              <h3>Your recommendations are waiting</h3>
              <p>
                Import music and start listening to build your personal mix.
              </p>
            </div>
          ) : (
            <div className="music-grid recommendation-grid">
              {recommendedSongs.slice(0, 4).map((song) => (
                <SongCard key={song.id} song={song} />
              ))}
            </div>
          )}

          <button
            type="button"
            className="recommendation-view-button"
            onClick={showRecommendations}
          >
            Explore all recommendations
          </button>
        </section>

        <div className="dashboard-panels">
          <section className="dashboard-panel">
            <div className="dashboard-panel-heading">
              <div>
                <p>YOUR LISTENING</p>
                <h2>Weekly activity</h2>
              </div>

              <CalendarDays size={22} />
            </div>

            <div className="activity-chart">
              {weeklyActivity.map((day) => {
                const height = day.seconds > 0
                  ? Math.max(
                      8,
                      (day.seconds / highestDailyActivity) * 100
                    )
                  : 4;

                return (
                  <div className="activity-day" key={day.key}>
                    <div className="activity-bar-area">
                      <div
                        className="activity-bar"
                        style={{ height: `${height}%` }}
                        title={`${formatDuration(day.seconds)} listened`}
                      />
                    </div>

                    <span>{day.label}</span>
                  </div>
                );
              })}
            </div>

            <p className="dashboard-chart-note">
              Listening time recorded over the last seven days.
            </p>
          </section>

          <section className="dashboard-panel">
            <div className="dashboard-panel-heading">
              <div>
                <p>YOUR COLLECTION</p>
                <h2>Library overview</h2>
              </div>

              <Library size={22} />
            </div>

            <div className="overview-list">
              <div>
                <span>Music collection</span>
                <strong>{totalSongs} songs</strong>
              </div>

              <div>
                <span>Unique artists</span>
                <strong>{totalArtists}</strong>
              </div>

              <div>
                <span>Albums collected</span>
                <strong>{totalAlbums}</strong>
              </div>

              <div>
                <span>Playlists created</span>
                <strong>{totalPlaylists}</strong>
              </div>

              <div>
                <span>Recently played</span>
                <strong>{recentlyPlayed.length}</strong>
              </div>
            </div>
          </section>
        </div>

        <section className="dashboard-panel dashboard-top-songs">
          <div className="dashboard-panel-heading">
            <div>
              <p>YOUR MOST LISTENED</p>
              <h2>Top played songs</h2>
            </div>

            <TrendingUp size={22} />
          </div>

          {topPlayedSongs.length === 0 ? (
            <div className="dashboard-empty">
              <Headphones size={35} />
              <h3>Your top songs will appear here</h3>
              <p>
                Start playing music to build your listening statistics.
              </p>
            </div>
          ) : (
            <div className="top-song-list">
              {topPlayedSongs.map((song, index) => (
                <div className="top-song-row" key={song.id}>
                  <span className="top-song-rank">{index + 1}</span>

                  <AlbumCover
                    song={song}
                    className="top-song-cover"
                  />

                  <div className="top-song-info">
                    <strong>{song.title}</strong>
                    <span>{song.artist}</span>
                  </div>

                  <span className="top-song-count">
                    {song.playCount} plays
                  </span>

                  <button
                    type="button"
                    onClick={() => playSong(song.id)}
                    title={`Play ${song.title}`}
                  >
                    <Play size={18} fill="currentColor" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <RecommendationSection
          title="Recently added"
          description="The latest songs in your collection."
          songsToShow={recentlyAddedSongs.slice(0, 4)}
          icon={Clock}
          emptyMessage="Your newly imported songs will appear here."
          sectionClassName="recently-added-section"
        />

        <RecommendationSection
          title="Your personal mix"
          description="A combination of familiar favourites and music you have not played yet."
          songsToShow={personalizedMix.slice(0, 4)}
          icon={Radio}
          emptyMessage="Import some songs to create your personal mix."
          sectionClassName="personalized-section"
        />

        <div className="dashboard-quick-actions">
          <button type="button" onClick={showAllSongs}>
            <Library size={19} /> Open music library
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current.click()}
          >
            <Upload size={19} /> Import more music
          </button>

          <button type="button" onClick={createPlaylist}>
            <Plus size={19} /> Create playlist
          </button>
        </div>
      </div>
    );
  }

  // =========================================
  // RECOMMENDATIONS PAGE
  // =========================================

  function RecommendationsPage() {
    return (
      <div className="recommendations-page">
        <div className="recommendations-hero">
          <div>
            <p className="greeting">YOUR PERSONAL MUSIC DISCOVERY</p>
            <h1>Made for your taste.</h1>
            <p>
              Discover music from your own collection using your listening
              habits and favourites.
            </p>
          </div>

          <div className="recommendations-hero-icon">
            <Sparkles size={48} />
          </div>
        </div>

        <div className="recommendation-mode">
          <button
            type="button"
            className={recommendationMode === "personalized" ? "active" : ""}
            onClick={() => setRecommendationMode("personalized")}
          >
            <Sparkles size={17} /> Personalized
          </button>

          <button
            type="button"
            className={recommendationMode === "popular" ? "active" : ""}
            onClick={() => setRecommendationMode("popular")}
          >
            <TrendingUp size={17} /> Most played
          </button>

          <button
            type="button"
            className={recommendationMode === "new" ? "active" : ""}
            onClick={() => setRecommendationMode("new")}
          >
            <Clock size={17} /> Recently added
          </button>
        </div>

        <RecommendationSection
          title={
            recommendationMode === "popular"
              ? "Your most played music"
              : recommendationMode === "new"
                ? "Fresh from your library"
                : "Recommended for you"
          }
          description={
            recommendationMode === "popular"
              ? "Songs you have played most often."
              : recommendationMode === "new"
                ? "Your latest imported tracks."
                : "Songs selected using your listening activity and favourites."
          }
          songsToShow={
            recommendationMode === "popular"
              ? mostPlayedSongs
              : recommendationMode === "new"
                ? recentlyAddedSongs
                : recommendedSongs
          }
          icon={Sparkles}
          emptyMessage="Import music to start receiving recommendations."
          sectionClassName={
            recommendationMode === "popular"
              ? "most-played-section"
              : recommendationMode === "new"
                ? "recently-added-section"
                : "personalized-section"
          }
        />

        <RecommendationSection
          title="Your personal mix"
          description="A mix of familiar music and tracks you have not explored yet."
          songsToShow={personalizedMix}
          icon={Radio}
          emptyMessage="Your personal mix will appear here when you add music."
          sectionClassName="personalized-section"
        />

        <section className="music-section">
          <div className="section-heading">
            <div>
              <h2>Discover artists</h2>
              <p>Artists ranked by your listening activity.</p>
            </div>

            <UserRound size={23} />
          </div>

          {discoveredArtists.length === 0 ? (
            <div className="playlist-empty">
              <UserRound size={35} />
              <p>Your artists will appear here after importing music.</p>
            </div>
          ) : (
            <div className="playlist-list">
              {discoveredArtists.map((artist) => (
                <div className="playlist-item" key={artist.name}>
                  <button
                    type="button"
                    className="playlist-open"
                    onClick={() => showArtist(artist.name)}
                  >
                    <span className="playlist-icon">
                      <AlbumCover
                        song={artist.coverSong}
                        className="mini-cover"
                      />
                    </span>

                    <span className="playlist-details">
                      <strong>{artist.name}</strong>
                      <span>
                        {artist.songCount} songs · {artist.plays} plays
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    className="playlist-open"
                    onClick={() => showArtist(artist.name)}
                  >
                    Explore
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <RecommendationSection
          title="Similar to what you're playing"
          description={
            currentSong
              ? `Because you're listening to ${currentSong.title}.`
              : "Play a song to discover similar music."
          }
          songsToShow={similarSongs}
          icon={Headphones}
          emptyMessage="Start playing a song to find similar music from your library."
        />
      </div>
    );
  }

  // =========================================
  // RENDER
  // =========================================

  return (
    <div className="app">
      <audio
        ref={audioRef}
        src={currentSong ? currentSong.url : undefined}
        preload="metadata"

        onTimeUpdate={(event) => {
          const audio = event.currentTarget;
          const time = audio.currentTime;

          setCurrentTime(time);

          const previousTime = previousAudioTimeRef.current;

          if (
            isPlaying &&
            previousTime !== null &&
            time >= previousTime &&
            time - previousTime <= 2.5
          ) {
            const elapsed = time - previousTime;

            if (elapsed > 0) {
              setListeningSeconds((previous) => previous + elapsed);

              const today = getDateKey(new Date());

              setDailyActivity((previous) => ({
                ...previous,
                [today]: Number(previous[today] || 0) + elapsed
              }));
            }
          }

          previousAudioTimeRef.current = time;

          if (Math.abs(time - lastProgressSaveRef.current) >= 5) {
            lastProgressSaveRef.current = time;

            if (currentSongId) {
              setPlaybackProgress((previous) => ({
                ...previous,
                [currentSongId]: time
              }));
            }
          }
        }}

        onLoadedMetadata={(event) => {
          const audio = event.currentTarget;

          setDuration(
            Number.isFinite(audio.duration) ? audio.duration : 0
          );

          audio.volume = volume;

          if (pendingSeekRef.current !== null) {
            const position = pendingSeekRef.current;

            if (Number.isFinite(audio.duration) && audio.duration > 0) {
              audio.currentTime = Math.min(position, audio.duration);
            }

            pendingSeekRef.current = null;
          }

          previousAudioTimeRef.current = audio.currentTime;
        }}

        onPause={() => {
          saveCurrentProgress();
          previousAudioTimeRef.current = null;
        }}

        onEnded={() => {
          previousAudioTimeRef.current = null;

          if (currentSongId) {
            setPlaybackProgress((previous) => ({
              ...previous,
              [currentSongId]: 0
            }));
          }

          if (repeatMode === "one" && audioRef.current) {
            audioRef.current.currentTime = 0;

            audioRef.current.play().catch((error) => {
              console.error("Repeat playback error:", error);
              setIsPlaying(false);
            });

            return;
          }

          playNextSong();
        }}

        onError={() => {
          if (currentSong) {
            console.error(
              "Unable to play:",
              currentSong.fileName || currentSong.title
            );

            setIsPlaying(false);
          }
        }}
      />

      <input
        ref={artworkInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={handleArtworkUpload}
      />

      {/* NOW PLAYING */}

      {showNowPlaying && (
        <div className="now-playing-overlay">
          <button
            type="button"
            className="close-now-playing"
            onClick={() => setShowNowPlaying(false)}
          >
            <X size={25} />
          </button>

          <div className="now-playing-content">
            <AlbumCover
              song={currentSong}
              className="large-album-cover"
            />

            <p className="now-playing-label">NOW PLAYING</p>

            <h1>
              {currentSong ? currentSong.title : "Nothing playing"}
            </h1>

            <p className="now-playing-artist">
              {currentSong ? currentSong.artist : "Choose a song"}
            </p>

            <div className="now-playing-controls">
              <button
                type="button"
                className={shuffle ? "active-option" : ""}
                onClick={() => setShuffle((previous) => !previous)}
              >
                <Shuffle size={22} />
              </button>

              <button type="button" onClick={playPreviousSong}>
                <SkipBack size={27} />
              </button>

              <button
                type="button"
                className="large-play-button"
                onClick={togglePlay}
              >
                {isPlaying ? <Pause size={28} /> : <Play size={28} />}
              </button>

              <button type="button" onClick={playNextSong}>
                <SkipForward size={27} />
              </button>

              <button
                type="button"
                className={repeatMode !== "off" ? "active-option" : ""}
                onClick={cycleRepeatMode}
              >
                <Repeat size={22} />

                {repeatMode === "one" && (
                  <span className="repeat-one">1</span>
                )}
              </button>
            </div>

            <div className="now-playing-progress">
              <span>{formatTime(currentTime)}</span>

              <input
                type="range"
                min="0"
                max={duration || 0}
                step="0.1"
                value={Math.min(currentTime, duration || 0)}
                onChange={handleSeek}
                disabled={!currentSong || !duration}
              />

              <span>{formatTime(duration)}</span>
            </div>
          </div>
        </div>
      )}

      {/* SIDEBAR */}

      <aside className="sidebar">
        <h1 className="logo">JUSIC<span>.</span></h1>

        <nav className="menu">
          <p className="menu-title">MENU</p>

          <button
            type="button"
            className={`nav-link ${libraryView === "dashboard" ? "active" : ""}`}
            onClick={showDashboard}
          >
            <Home size={20} /> Dashboard
          </button>

          <button
            type="button"
            className={`nav-link ${libraryView === "recommendations" ? "active" : ""}`}
            onClick={showRecommendations}
          >
            <Sparkles size={20} /> For You
          </button>

          <button
            type="button"
            className="nav-link"
            onClick={focusSearch}
          >
            <Compass size={20} /> Explore music
          </button>

          <button
            type="button"
            className="nav-link"
            onClick={focusSearch}
          >
            <Search size={20} /> Search
          </button>
        </nav>

        <nav className="menu">
          <p className="menu-title">YOUR LIBRARY</p>

          <button
            type="button"
            className="nav-link"
            onClick={showAllSongs}
          >
            <Library size={20} /> My Library
          </button>

          <button
            type="button"
            className="nav-link"
            onClick={showFavorites}
          >
            <Heart size={20} /> Favourite Songs
          </button>

          <button
            type="button"
            className="nav-link"
            onClick={showRecentlyPlayed}
          >
            <Clock3 size={20} /> Recently Played
          </button>

          <button
            type="button"
            className="nav-link"
            onClick={showQueue}
          >
            <ListMusic size={20} /> Your Queue
          </button>

          <button
            type="button"
            className="nav-link"
            onClick={() => fileInputRef.current.click()}
          >
            <Plus size={20} /> Add Music
          </button>
        </nav>

        <div className="menu playlist-nav">
          <p className="menu-title">ARTISTS</p>

          {artists.length === 0 ? (
            <p className="sidebar-empty">No artists yet</p>
          ) : (
            artists.map((artist) => (
              <button
                type="button"
                className="nav-link"
                key={artist}
                onClick={() => showArtist(artist)}
              >
                <UserRound size={19} />
                <span className="nav-link-text">{artist}</span>
              </button>
            ))
          )}
        </div>

        <div className="menu playlist-nav">
          <p className="menu-title">ALBUMS</p>

          {albums.length === 0 ? (
            <p className="sidebar-empty">No albums yet</p>
          ) : (
            albums.map((album) => (
              <button
                type="button"
                className="nav-link"
                key={album.key}
                onClick={() => showAlbum(album.key)}
              >
                <Disc3 size={19} />
                <span className="nav-link-text">{album.album}</span>
              </button>
            ))
          )}
        </div>

        <div className="menu playlist-nav">
          <p className="menu-title">YOUR PLAYLISTS</p>

          {playlists.length === 0 ? (
            <p className="sidebar-empty">No playlists yet</p>
          ) : (
            playlists.map((playlist) => (
              <button
                type="button"
                className="nav-link"
                key={playlist.id}
                onClick={() => showPlaylist(playlist.id)}
              >
                <ListMusic size={19} />
                <span className="nav-link-text">{playlist.name}</span>
              </button>
            ))
          )}

          <button
            type="button"
            className="nav-link"
            onClick={createPlaylist}
          >
            <Plus size={20} /> Create playlist
          </button>
        </div>

        <div className="sidebar-bottom">
          <Music2 size={18} />
          <span>Your music, your world.</span>
        </div>
      </aside>

      {/* MAIN CONTENT */}

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="greeting">WELCOME BACK</p>

            <h2>
              {libraryView === "dashboard"
                ? "Your music at a glance."
                : libraryView === "recommendations"
                  ? "Discover your next favourite."
                  : "Discover your sound."}
            </h2>
          </div>

          <div className="profile">J</div>
        </header>

      <div className="search-container">
    <Search size={20} className="search-icon" />

    <input
        type="search"
        placeholder="Search songs, artists or albums..."
        value={searchQuery}
        onChange={(event) => setSearchQuery(event.target.value)}
    />

    {searchQuery && (
        <button
            type="button"
            className="search-clear-button"
            onClick={() => setSearchQuery("")}
            aria-label="Clear search"
        >
            <X size={18} />
        </button>
    )}
</div>

        {/* COMBINED ONLINE SEARCH RESULTS */}

        {searchQuery.trim().length >= 2 && (
          <section className="music-section online-search-section">
            <div className="section-heading">
              <div>
                <h2>Discover music online</h2>
                <p>
                  Search across Audius, Jamendo, iTunes and MusicBrainz.
                </p>
              </div>

              <Radio size={23} />
            </div>

            {onlineLoading ? (
              <div className="playlist-empty">
                <Radio size={35} />
                <p>Searching multiple music providers...</p>
              </div>
            ) : onlineError ? (
              <div className="playlist-empty">
                <Radio size={35} />
                <p>{onlineError}</p>
              </div>
            ) : onlineResults.length === 0 ? (
              <div className="playlist-empty">
                <Search size={35} />
                <p>No online tracks found for "{searchQuery}".</p>
              </div>
            ) : (
              <>
                <div className="section-heading">
                  <span>{onlineResults.length} results found</span>
                  <span>All providers</span>
                </div>

                <div className="music-grid">
                  {onlineResults.map((track) => {
                    const trackId = track.id;

                    const isFavorite = favorites.includes(trackId);

                    const canPlay =
                      (track.streamable && track.streamUrl) ||
                      Boolean(track.previewUrl);

                    const displaySong = {
                      id: trackId,
                      title: track.title || "Unknown Track",
                      artist: track.artist || "Unknown Artist",
                      album: track.album || track.source || "Online Music",
                      artworkUrl: track.artwork || null
                    };

                    return (
                      <article className="music-card" key={trackId}>
                        <button
                          type="button"
                          className="cover"
                          disabled={!canPlay}
                          onClick={() => playOnlineSong(track)}
                          title={canPlay ? "Play track" : "Audio unavailable"}
                        >
                          <AlbumCover
                            song={displaySong}
                            className="local-cover"
                          />

                          <span className="card-play">
                            {canPlay ? (
                              <Play size={20} fill="black" />
                            ) : (
                              <Music2 size={20} />
                            )}
                          </span>
                        </button>

                        <h3 title={displaySong.title}>
                          {displaySong.title}
                        </h3>

                        <p>{displaySong.artist}</p>

                        <p className="song-album-label">
                          {track.source || "Online"} ·{" "}
                          {formatTime(Number(track.duration) || 0)}
                        </p>

                        <p className="song-album-label">
                          {canPlay
                            ? track.previewUrl && !track.streamable
                              ? "Preview available"
                              : "Playback available"
                            : "Metadata only"}
                        </p>

                        <div className="song-actions">
                          <button
                            type="button"
                            className={isFavorite ? "favorite-active" : ""}
                            title="Toggle favourite"
                            onClick={() => {
                              rememberOnlineTrack(track);
                              toggleFavorite(trackId);
                            }}
                          >
                            <Heart
                              size={19}
                              fill={isFavorite ? "currentColor" : "none"}
                            />
                          </button>

                          <button
                            type="button"
                            title={canPlay ? "Play track" : "Audio unavailable"}
                            disabled={!canPlay}
                            onClick={() => playOnlineSong(track)}
                          >
                            <Play size={19} />
                          </button>

                          <button
                            type="button"
                            title="Play next"
                            disabled={!canPlay}
                            onClick={() => addOnlineToPlayNext(track)}
                          >
                            <ListPlus size={19} />
                          </button>

                          <button
                            type="button"
                            title="Add to queue"
                            disabled={!canPlay}
                            onClick={() => addOnlineToQueue(track)}
                          >
                            <ListMusic size={19} />
                          </button>

                          <select
                            aria-label={`Add ${displaySong.title} to a playlist`}
                            value=""
                            onChange={(event) => {
                              if (event.target.value) {
                                rememberOnlineTrack(track);
                                addToPlaylist(
                                  event.target.value,
                                  trackId
                                );
                              }
                            }}
                          >
                            <option value="">Playlist</option>

                            {playlists.map((playlist) => (
                              <option
                                key={playlist.id}
                                value={playlist.id}
                              >
                                {playlist.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        )}

        {libraryView === "dashboard" ? (
          <Dashboard />
        ) : libraryView === "recommendations" ? (
          <RecommendationsPage />
        ) : (
          <>
            <section className="music-section">
              <div className="section-heading">
                <h2>{sectionTitle}</h2>

                <div className="library-heading-actions">
                  <span>{visibleSongs.length} songs</span>

                  <div className="sort-control">
                    <ArrowUpDown size={17} />

                    <select
                      value={sortBy}
                      onChange={(event) => setSortBy(event.target.value)}
                      aria-label="Sort music"
                    >
                      <option value="recent">Recently added</option>
                      <option value="title">Song title</option>
                      <option value="artist">Artist</option>
                      <option value="album">Album</option>
                    </select>
                  </div>

                  {libraryView === "queue" && (
                    <button
                      type="button"
                      onClick={clearQueue}
                      disabled={playQueue.length === 0}
                    >
                      Clear queue
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={showDashboard}
                  >
                    Dashboard
                  </button>

                  <button
                    type="button"
                    onClick={clearMusicLibrary}
                    className="clear-library-button"
                  >
                    Clear library
                  </button>
                </div>
              </div>

              {visibleSongs.length === 0 ? (
                <div className="empty-library">
                  <Music2 size={45} />
                  <h3>
                    {libraryView === "queue"
                      ? "Your queue is empty"
                      : libraryView === "favorites"
                        ? "No favourite songs yet"
                        : "Your library is waiting"}
                  </h3>

                  <p>
                    {libraryView === "queue"
                      ? "Add songs from your library or online search results."
                      : "Import audio files from your computer or search online music."}
                  </p>

                  <button
                    type="button"
                    className="explore-button"
                    onClick={() => {
                      if (libraryView === "queue") {
                        focusSearch();
                      } else {
                        fileInputRef.current.click();
                      }
                    }}
                  >
                    <Plus size={17} />
                    {libraryView === "queue"
                      ? "Search for music"
                      : "Add your first songs"}
                  </button>
                </div>
              ) : (
                <div className="music-grid">
                  {visibleSongs.map((song, index) => (
                    <SongCard
                      song={song}
                      key={
                        libraryView === "queue"
                          ? `${song.id}-${index}`
                          : song.id
                      }
                    />
                  ))}
                </div>
              )}
            </section>

            <section className="music-section">
              <div className="section-heading">
                <h2>Browse artists</h2>
                <span>{artists.length} artists</span>
              </div>

              {artists.length === 0 ? (
                <div className="playlist-empty">
                  <UserRound size={35} />
                  <p>Your artists will appear here.</p>
                </div>
              ) : (
                <div className="playlist-list">
                  {artists.map((artist) => {
                    const artistSongs = songs.filter(
                      (song) => song.artist === artist
                    );

                    return (
                      <div className="playlist-item" key={artist}>
                        <button
                          type="button"
                          className="playlist-open"
                          onClick={() => showArtist(artist)}
                        >
                          <span className="playlist-icon">
                            <AlbumCover
                              song={artistSongs[0]}
                              className="mini-cover"
                            />
                          </span>

                          <span className="playlist-details">
                            <strong>{artist}</strong>
                            <span>{artistSongs.length} songs</span>
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="music-section">
              <div className="section-heading">
                <h2>Browse albums</h2>
                <span>{albums.length} albums</span>
              </div>

              <div className="music-grid">
                {albums.map((album) => {
                  const albumSongs = songs.filter(
                    (song) =>
                      `${song.artist}|||${song.album}` === album.key
                  );

                  return (
                    <article className="music-card" key={album.key}>
                      <button
                        type="button"
                        className="cover"
                        onClick={() => showAlbum(album.key)}
                      >
                        <AlbumCover
                          song={albumSongs[0]}
                          className="local-cover"
                        />

                        <span className="card-play">
                          <Disc3 size={22} />
                        </span>
                      </button>

                      <h3 title={album.album}>{album.album}</h3>
                      <p>{album.artist}</p>
                      <p>{albumSongs.length} songs</p>

                      <button
                        type="button"
                        className="explore-button"
                        onClick={() => showAlbum(album.key)}
                      >
                        View album
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>

            <section className="music-section">
              <div className="section-heading">
                <h2>Recently played</h2>

                <button
                  type="button"
                  onClick={showRecentlyPlayed}
                >
                  View history
                </button>
              </div>

              {recentSongs.length === 0 ? (
                <div className="playlist-empty">
                  <Clock3 size={35} />
                  <p>Your recently played songs will appear here.</p>
                </div>
              ) : (
                <div className="music-grid">
                  {recentSongs.slice(0, 4).map((song) => (
                    <SongCard key={song.id} song={song} />
                  ))}
                </div>
              )}
            </section>

            <section className="music-section">
              <div className="section-heading">
                <h2>Up next</h2>

                <button
                  type="button"
                  onClick={showQueue}
                >
                  View queue ({playQueue.length})
                </button>
              </div>

              {queuedSongs.length === 0 ? (
                <div className="playlist-empty">
                  <ListMusic size={35} />
                  <p>Your upcoming songs will appear here.</p>
                </div>
              ) : (
                <div className="playlist-list">
                  {queuedSongs.slice(0, 5).map((song, index) => (
                    <div
                      className="playlist-item"
                      key={`${song.id}-${index}`}
                    >
                      <button
                        type="button"
                        className="playlist-open"
                        onClick={() => {
                          removeFromQueue(song.id);
                          playAnyTrack(song.id, song);
                        }}
                      >
                        <span className="playlist-icon">
                          <AlbumCover
                            song={song}
                            className="mini-cover"
                          />
                        </span>

                        <span className="playlist-details">
                          <strong>{song.title}</strong>
                          <span>{song.artist}</span>
                        </span>
                      </button>

                      <button
                        type="button"
                        className="playlist-delete"
                        onClick={() => removeFromQueue(song.id)}
                      >
                        <X size={18} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="music-section">
              <div className="section-heading">
                <h2>Your daily mix</h2>
                <span>Jusic playlists</span>
              </div>

              <div className="playlist-banner">
                <div>
                  <p>JUSIC PLAYLIST</p>
                  <h2>Feel the rhythm.</h2>
                  <p>Your daily dose of great music.</p>
                </div>

                <Music2 size={80} />
              </div>
            </section>

            <section className="music-section">
              <div className="section-heading">
                <h2>Your playlists</h2>

                <button
                  type="button"
                  className="create-playlist-button"
                  onClick={createPlaylist}
                >
                  <Plus size={17} /> Create playlist
                </button>
              </div>

              {playlists.length === 0 ? (
                <div className="playlist-empty">
                  <ListMusic size={35} />
                  <p>You haven't created any playlists yet.</p>
                </div>
              ) : (
                <div className="playlist-list">
                  {playlists.map((playlist) => (
                    <div className="playlist-item" key={playlist.id}>
                      <button
                        type="button"
                        className="playlist-open"
                        onClick={() => showPlaylist(playlist.id)}
                      >
                        <span className="playlist-icon">
                          <Music2 size={25} />
                        </span>

                        <span className="playlist-details">
                          <strong>{playlist.name}</strong>
                          <span>{playlist.songIds.length} songs</span>
                        </span>
                      </button>

                      <button
                        type="button"
                        className="playlist-delete"
                        onClick={() => deletePlaylist(playlist.id)}
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          multiple
          hidden
          onChange={handleUpload}
        />
      </main>

      {/* BOTTOM PLAYER */}

      <footer className="player">
        <div className="now-playing">
          <AlbumCover
            song={currentSong}
            className="mini-cover"
          />

          <div className="track-info">
            <h4>{currentSong ? currentSong.title : "Select a song"}</h4>
            <p>{currentSong ? currentSong.artist : "Nothing playing"}</p>
          </div>

          <button
            type="button"
            className="open-now-playing"
            onClick={() => setShowNowPlaying(true)}
          >
            <Music2 size={20} />
          </button>

          <button
            type="button"
            disabled={!currentSong}
            className={
              currentSong && favorites.includes(currentSong.id)
                ? "favorite-active"
                : ""
            }
            onClick={() => {
              if (currentSong) {
                toggleFavorite(currentSong.id);
              }
            }}
          >
            <Heart
              size={18}
              fill={
                currentSong && favorites.includes(currentSong.id)
                  ? "currentColor"
                  : "none"
              }
            />
          </button>
        </div>

        <div className="player-controls">
          <div className="control-buttons">
            <button
              type="button"
              className={
                shuffle
                  ? "player-option active-option"
                  : "player-option"
              }
              onClick={() => setShuffle((previous) => !previous)}
            >
              <Shuffle size={18} />
            </button>

            <button
              type="button"
              onClick={playPreviousSong}
              disabled={
                !currentSong &&
                songs.length === 0 &&
                onlineResults.length === 0
              }
            >
              <SkipBack size={21} />
            </button>

            <button
              type="button"
              className="play-button"
              onClick={togglePlay}
            >
              {isPlaying ? <Pause size={19} /> : <Play size={19} />}
            </button>

            <button
              type="button"
              onClick={playNextSong}
              disabled={
                !currentSong &&
                songs.length === 0 &&
                playQueue.length === 0 &&
                onlineResults.length === 0
              }
            >
              <SkipForward size={21} />
            </button>

            <button
              type="button"
              className={
                repeatMode !== "off"
                  ? "player-option active-option"
                  : "player-option"
              }
              onClick={cycleRepeatMode}
            >
              <Repeat size={18} />

              {repeatMode === "one" && (
                <span className="repeat-one">1</span>
              )}
            </button>
          </div>

          <div className="progress">
            <span>{formatTime(currentTime)}</span>

            <input
              type="range"
              className="progress-slider"
              min="0"
              max={duration || 0}
              step="0.1"
              value={Math.min(currentTime, duration || 0)}
              onChange={handleSeek}
              disabled={!currentSong || !duration}
            />

            <span>{formatTime(duration)}</span>
          </div>
        </div>

        <div className="volume">
          <Volume2 size={20} />

          <input
            type="range"
            className="volume-slider"
            min="0"
            max="1"
            step="0.01"
            value={volume}
            onChange={(event) => setVolume(Number(event.target.value))}
          />
        </div>
      </footer>
    </div>
  );
}

export default App;
