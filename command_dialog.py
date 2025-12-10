#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Minecraft Bot コマンド入力ダイアログ
Python GUIでコマンドを入力・管理する
"""

import tkinter as tk
from tkinter import ttk, messagebox, scrolledtext
import json
import os
import sys
import subprocess
import threading
import yaml
import requests
from datetime import datetime
from typing import List, Dict, Optional
import platform
import socket
import time
import re

class CommandDialog:
    def __init__(self, bot_url='http://localhost:3000', project_dir=None):
        self.bot_url = bot_url
        
        # プロジェクトディレクトリの決定
        if project_dir:
            self.project_dir = os.path.abspath(project_dir)
        else:
            # スクリプトファイルの場所からプロジェクトルートを探す
            script_dir = os.path.dirname(os.path.abspath(__file__))
            # package.jsonがあるディレクトリを探す
            current_dir = script_dir
            while current_dir != os.path.dirname(current_dir):  # ルートに到達するまで
                if os.path.exists(os.path.join(current_dir, 'package.json')):
                    self.project_dir = current_dir
                    break
                current_dir = os.path.dirname(current_dir)
            else:
                # package.jsonが見つからない場合はスクリプトのディレクトリを使用
                self.project_dir = script_dir
        
        self.history_file = os.path.join(self.project_dir, 'command_history.json')
        self.config_file = os.path.join(self.project_dir, 'config.yaml')
        self.log_dir = os.path.join(self.project_dir, 'logs')
        self.command_history = self.load_history()
        self.config = self.load_config()
        
        # プロセス管理
        self.bot_process = None
        
        # ログ監視用
        self.log_file_path = None
        self.last_log_position = 0
        self.log_monitor_running = False
        
        # Bot活動状況
        self.current_activity = None
        
        # プロジェクトディレクトリをログに出力
        print(f'プロジェクトディレクトリ: {self.project_dir}')
        
        # GUIの初期化
        self.root = tk.Tk()
        self.root.title('Minecraft Bot コントロールパネル')
        self.root.geometry('1400x900')
        self.root.resizable(True, True)
        
        # 終了時の処理
        self.root.protocol("WM_DELETE_WINDOW", self.on_closing)
        
        self.setup_ui()
        self.update_command_combo()
        
        # 定期的にステータスを確認
        self.check_status()
        self.check_server_status()
        self.check_processes()
        self.check_activity()
        
        # ログファイル監視を開始
        self.start_log_monitor()
        
    def load_config(self) -> dict:
        """config.yamlを読み込み"""
        try:
            if os.path.exists(self.config_file):
                with open(self.config_file, 'r', encoding='utf-8') as f:
                    return yaml.safe_load(f) or {}
        except Exception as e:
            print(f'設定読み込みエラー: {e}')
        return {}
    
    def load_history(self) -> List[Dict]:
        """履歴を読み込み"""
        if os.path.exists(self.history_file):
            try:
                with open(self.history_file, 'r', encoding='utf-8') as f:
                    return json.load(f)
            except Exception as e:
                print(f'履歴読み込みエラー: {e}')
        return []
    
    def save_history(self):
        """履歴を保存"""
        try:
            with open(self.history_file, 'w', encoding='utf-8') as f:
                json.dump(self.command_history, f, ensure_ascii=False, indent=2)
        except Exception as e:
            messagebox.showerror('エラー', f'履歴保存エラー: {e}')
    
    def add_to_history(self, command: str):
        """コマンドを履歴に追加"""
        if not command.strip():
            return
        
        # 既存のコマンドを検索
        existing_index = None
        for i, item in enumerate(self.command_history):
            if item.get('command') == command:
                existing_index = i
                break
        
        if existing_index is not None:
            # 既存のコマンドの使用回数と最終使用日時を更新
            item = self.command_history.pop(existing_index)
            item['useCount'] = item.get('useCount', 0) + 1
            item['lastUsed'] = datetime.now().isoformat()
            self.command_history.insert(0, item)
        else:
            # 新しいコマンドを追加
            self.command_history.insert(0, {
                'command': command,
                'useCount': 1,
                'lastUsed': datetime.now().isoformat(),
                'createdAt': datetime.now().isoformat()
            })
        
        # 履歴を最大100件に制限
        if len(self.command_history) > 100:
            self.command_history = self.command_history[:100]
        
        self.save_history()
        self.update_command_combo()
    
    def setup_ui(self):
        """UIをセットアップ"""
        # スタイル（大きめボタン）
        style = ttk.Style()
        style.configure('Large.TButton', font=('Arial', 11), padding=(10, 6))

        # メインフレーム
        main_frame = ttk.Frame(self.root, padding="10")
        main_frame.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        
        self.root.columnconfigure(0, weight=1)
        self.root.rowconfigure(0, weight=1)
        main_frame.columnconfigure(0, weight=1)
        # 上: ボタン行 (row=1), 中: 活動状況 (row=2), 下: ログ (row=3)
        main_frame.rowconfigure(1, weight=0)
        main_frame.rowconfigure(2, weight=1)   # 活動状況
        main_frame.rowconfigure(3, weight=6)   # ログ: 全体の約3/4を確保
        
        # タイトル
        title_label = ttk.Label(main_frame, text='Minecraft Bot コントロールパネル', 
                               font=('Arial', 18, 'bold'))
        title_label.grid(row=0, column=0, pady=(0, 10))
        
        # 上部: ボタン類を1行にまとめる
        button_frame = ttk.Frame(main_frame)
        button_frame.grid(row=1, column=0, sticky=(tk.W, tk.E), pady=(0, 10))
        for i in range(10):
            button_frame.columnconfigure(i, weight=0)
        button_frame.columnconfigure(5, weight=1)  # コマンド入力を広げる
        
        # Bot起動/停止ボタン
        self.bot_start_button = ttk.Button(button_frame, text='Bot起動', 
                                          command=self.start_bot, state=tk.NORMAL, style='Large.TButton')
        self.bot_start_button.grid(row=0, column=0, padx=(0, 10), ipady=4)
        
        self.bot_stop_button = ttk.Button(button_frame, text='Bot停止', 
                                         command=self.stop_bot, state=tk.DISABLED, style='Large.TButton')
        self.bot_stop_button.grid(row=0, column=1, padx=(0, 10), ipady=4)
        
        self.bot_status_label = ttk.Label(button_frame, text='状態: 未起動', foreground='gray')
        self.bot_status_label.grid(row=0, column=2, padx=(0, 10))
        
        # サーバー状態表示
        self.server_status_label = ttk.Label(button_frame, text='サーバー: 確認中...', foreground='blue')
        self.server_status_label.grid(row=0, column=3, padx=(0, 10))
        
        # コマンド入力（ComboBox形式）
        ttk.Label(button_frame, text='コマンド:').grid(row=0, column=4, padx=(0, 10))
        
        self.command_combo = ttk.Combobox(button_frame, font=('Consolas', 10), 
                                          state='normal', width=30)
        self.command_combo.grid(row=0, column=5, padx=(0, 10), sticky=(tk.W, tk.E))
        
        # Enterキーで送信
        self.command_combo.bind('<Return>', lambda e: self.send_command())
        # フォーカス時にIMEを有効化（Windows）
        if platform.system() == 'Windows':
            try:
                self.command_combo.bind('<FocusIn>', self._enable_ime)
            except:
                pass
        
        send_button = ttk.Button(button_frame, text='送信', command=self.send_command, style='Large.TButton')
        send_button.grid(row=0, column=6, padx=(0, 10))
        
        # 履歴クリアボタン
        clear_button = ttk.Button(button_frame, text='履歴クリア', command=self.clear_history)
        clear_button.grid(row=0, column=7, padx=(0, 10))
        
        # ログファイルを開くボタン
        view_log_button = ttk.Button(button_frame, text='ログファイルを開く', 
                                    command=self.open_log_file)
        view_log_button.grid(row=0, column=8, padx=(0, 10))
        
        # 接続ステータス
        self.status_label = ttk.Label(button_frame, text='接続中...', foreground='blue')
        self.status_label.grid(row=0, column=9, sticky=tk.E)
        
        # Botの現在の活動状況表示（ログウインドウの上）
        activity_frame = ttk.LabelFrame(main_frame, text='Botの現在の活動状況', padding="10")
        activity_frame.grid(row=2, column=0, sticky=(tk.W, tk.E, tk.N, tk.S), pady=(0, 10))
        activity_frame.columnconfigure(0, weight=1)
        
        self.activity_text = scrolledtext.ScrolledText(activity_frame, height=5, font=('Consolas', 10))
        self.activity_text.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        self.activity_text.config(state=tk.DISABLED)
        # 初期表示
        self.update_activity_display(None)
        
        # ログ表示エリア（全幅、3/4のサイズ）
        log_display_frame = ttk.LabelFrame(main_frame, text='Botログ（すべての状況）', padding="10")
        log_display_frame.grid(row=3, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        log_display_frame.columnconfigure(0, weight=1)
        log_display_frame.rowconfigure(0, weight=1)
        
        self.log_text = scrolledtext.ScrolledText(log_display_frame, height=28, font=('Consolas', 9))
        self.log_text.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        self.log_text.config(state=tk.DISABLED)
        
        # ログのカラー表示用タグを設定
        self.log_text.tag_config('INFO', foreground='blue')
        self.log_text.tag_config('ERROR', foreground='red')
        self.log_text.tag_config('WARN', foreground='orange')
        self.log_text.tag_config('SUCCESS', foreground='green')
        self.log_text.tag_config('DEBUG', foreground='gray')
        self.log_text.tag_config('AI', foreground='cyan')
        self.log_text.tag_config('建築', foreground='yellow')
        self.log_text.tag_config('ボット', foreground='magenta')
        self.log_text.tag_config('GUI', foreground='purple')
        self.log_text.tag_config('チャット', foreground='lightblue')
    
    def _enable_ime(self, event):
        """IMEを有効化（Windows用）"""
        try:
            event.widget.focus_set()
        except:
            pass
    
    def update_command_combo(self):
        """ComboBoxの履歴を更新"""
        # 最近使用した順にソート
        sorted_history = sorted(self.command_history, 
                              key=lambda x: x.get('lastUsed', ''), 
                              reverse=True)
        
        commands = [item.get('command', '') for item in sorted_history[:50]]
        self.command_combo['values'] = commands
    
    def is_server_running(self) -> bool:
        """サーバーが起動しているか確認"""
        try:
            server_config = self.config.get('server', {})
            host = server_config.get('host', 'localhost')
            port = server_config.get('port', 25565)
            
            sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            sock.settimeout(0.5)
            result = sock.connect_ex((host, port))
            sock.close()
            return result == 0
        except Exception:
            return False
    
    def start_server(self, callback=None):
        """サーバーを起動"""
        def start_in_thread():
            try:
                self.root.after(0, lambda: self.log_message('サーバーを起動中...'))
                start_server_js = os.path.join(self.project_dir, 'start-server.js')
                
                if not os.path.exists(start_server_js):
                    self.root.after(0, lambda: self.log_message('警告: start-server.jsが見つかりません。サーバーを手動で起動してください。'))
                    if callback:
                        self.root.after(0, lambda: callback(False))
                    return False
                
                # Node.jsでサーバー起動スクリプトを実行
                if platform.system() == 'Windows':
                    subprocess.Popen(
                        ['cmd', '/c', 'start', 'cmd', '/k', 'node', 'start-server.js'],
                        cwd=self.project_dir,
                        creationflags=subprocess.CREATE_NEW_CONSOLE
                    )
                else:
                    subprocess.Popen(
                        ['node', 'start-server.js'],
                        cwd=self.project_dir
                    )
                
                # サーバーが起動するまで待機（最大60秒）
                self.root.after(0, lambda: self.log_message('サーバーの起動を待機中...'))
                import time
                for i in range(60):  # 最大60秒待機
                    time.sleep(1)
                    if self.is_server_running():
                        self.root.after(0, lambda: self.log_message('✓ サーバーが起動しました'))
                        if callback:
                            self.root.after(0, lambda: callback(True))
                        return True
                
                self.root.after(0, lambda: self.log_message('警告: サーバーの起動がタイムアウトしました（60秒）'))
                if callback:
                    self.root.after(0, lambda: callback(False))
                return False
            except Exception as e:
                self.root.after(0, lambda: self.log_message(f'サーバー起動エラー: {e}'))
                if callback:
                    self.root.after(0, lambda: callback(False))
                return False
        
        thread = threading.Thread(target=start_in_thread, daemon=True)
        thread.start()
        return thread
    
    def start_bot(self):
        """Botを起動（サーバーが起動していない場合は自動起動）"""
        if self.bot_process and self.bot_process.poll() is None:
            messagebox.showinfo('情報', 'Botは既に起動しています')
            return
        
        try:
            self.log_message('Botを起動中...')
            self.bot_start_button.config(state=tk.DISABLED)
            
            # プロジェクトディレクトリの確認
            if not os.path.exists(self.project_dir):
                raise Exception(f'プロジェクトディレクトリが見つかりません: {self.project_dir}')
            
            package_json = os.path.join(self.project_dir, 'package.json')
            if not os.path.exists(package_json):
                raise Exception(f'package.jsonが見つかりません: {package_json}')
            
            # サーバーが起動しているか確認
            def check_and_start():
                if not self.is_server_running():
                    self.root.after(0, lambda: self.log_message('サーバーが起動していません。サーバーを起動します...'))
                    # サーバー起動（コールバックでBot起動）
                    self.start_server(callback=lambda success: self.root.after(0, self._start_bot_process))
                else:
                    # サーバーが既に起動している場合はすぐにBotを起動
                    self.root.after(0, self._start_bot_process)
            
            # 別スレッドでサーバー確認と起動
            threading.Thread(target=check_and_start, daemon=True).start()
            
        except Exception as e:
            messagebox.showerror('エラー', f'Bot起動エラー: {e}')
            self.bot_start_button.config(state=tk.NORMAL)
            self.bot_status_label.config(text='状態: 起動失敗', foreground='red')
            self.log_message(f'Bot起動エラー: {e}')
    
    def _start_bot_process(self):
        """Botプロセスを実際に起動"""
        try:
            # npm startを実行
            if platform.system() == 'Windows':
                self.bot_process = subprocess.Popen(
                    ['cmd', '/c', 'start', 'cmd', '/k', 'npm', 'start'],
                    cwd=self.project_dir,
                    stdout=None,
                    stderr=None,
                    stdin=None,
                    creationflags=subprocess.CREATE_NEW_CONSOLE
                )
            else:
                self.bot_process = subprocess.Popen(
                    ['npm', 'start'],
                    cwd=self.project_dir,
                    stdout=None,
                    stderr=None,
                    stdin=None
                )
            
            # 少し待ってからプロセスの状態を確認
            def check_after_start():
                import time
                time.sleep(2)  # 2秒待つ
                self.root.after(0, self._verify_bot_started)
            
            threading.Thread(target=check_after_start, daemon=True).start()
            
            self.bot_stop_button.config(state=tk.NORMAL)
            self.bot_status_label.config(text='状態: 起動中...', foreground='orange')
            self.log_message(f'Bot起動コマンドを実行しました (作業ディレクトリ: {self.project_dir})')
            self.log_message('新しいコンソールウィンドウでBotが起動します')
            
            # ログファイル監視を開始
            self.start_log_monitor()
            
        except Exception as e:
            messagebox.showerror('エラー', f'Bot起動エラー: {e}')
            self.bot_start_button.config(state=tk.NORMAL)
            self.bot_status_label.config(text='状態: 起動失敗', foreground='red')
            self.log_message(f'Bot起動エラー: {e}')
    
    def _verify_bot_started(self):
        """Botが正常に起動したか確認"""
        try:
            if platform.system() == 'Windows':
                result = subprocess.run(['tasklist', '/FI', 'IMAGENAME eq node.exe'], 
                                      capture_output=True, text=True, timeout=3)
                if 'node.exe' in result.stdout:
                    self.bot_status_label.config(text='状態: 実行中', foreground='green')
                    self.log_message('Botが正常に起動しました')
                else:
                    if self.bot_process and self.bot_process.poll() is not None:
                        self.bot_status_label.config(text='状態: 起動失敗', foreground='red')
                        self.bot_start_button.config(state=tk.NORMAL)
                        self.bot_stop_button.config(state=tk.DISABLED)
                        self.log_message('警告: Botプロセスが見つかりません。コンソールウィンドウでエラーを確認してください。')
        except Exception as e:
            self.log_message(f'プロセス確認エラー: {e}')
    
    def stop_bot(self):
        """Botを停止"""
        try:
            if messagebox.askyesno('確認', 'Botを停止しますか？'):
                self.log_message('Botを停止中...')
                
                if platform.system() == 'Windows':
                    # プロジェクト配下のindex.jsを実行しているnode.exeのみ終了
                    ps_kill = (
                        "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | "
                        f"Where-Object {{ $_.CommandLine -like '*{self.project_dir.replace('\\\\', '\\\\\\\\')}*index.js*' }} | "
                        "ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
                    )
                    subprocess.run(['powershell', '-Command', ps_kill], capture_output=True, text=True, timeout=3)
                    # GUI経由で起動したプロセスツリーが残っている場合にも対処
                    if self.bot_process:
                        subprocess.run(['taskkill', '/F', '/T', '/PID', str(self.bot_process.pid)], 
                                     capture_output=True)
                else:
                    if self.bot_process:
                        self.bot_process.terminate()
                        try:
                            self.bot_process.wait(timeout=5)
                        except subprocess.TimeoutExpired:
                            self.bot_process.kill()
                    # プロジェクト配下のindex.jsに限定して終了
                    subprocess.run(['pkill', '-f', f'node.*{self.project_dir}.*index.js'], capture_output=True)
                
                self.bot_process = None
                self.bot_start_button.config(state=tk.NORMAL)
                self.bot_stop_button.config(state=tk.DISABLED)
                self.bot_status_label.config(text='状態: 停止', foreground='gray')
                self.log_message('Botを停止しました')
                
                # ログ監視を停止
                self.stop_log_monitor()
        except Exception as e:
            messagebox.showerror('エラー', f'Bot停止エラー: {e}')
            self.log_message(f'Bot停止エラー: {e}')
    
    def open_log_file(self):
        """ログファイルを開く"""
        if not os.path.exists(self.log_dir):
            messagebox.showinfo('情報', 'ログディレクトリが存在しません')
            return
        
        log_files = []
        if os.path.exists(self.log_dir):
            for file in os.listdir(self.log_dir):
                if file.endswith('.log'):
                    file_path = os.path.join(self.log_dir, file)
                    log_files.append((os.path.getmtime(file_path), file_path))
        
        if not log_files:
            messagebox.showinfo('情報', 'ログファイルが見つかりません')
            return
        
        latest_log = max(log_files, key=lambda x: x[0])[1]
        
        try:
            if platform.system() == 'Windows':
                os.startfile(latest_log)
            elif platform.system() == 'Darwin':  # macOS
                subprocess.run(['open', latest_log])
            else:  # Linux
                subprocess.run(['xdg-open', latest_log])
            
            self.log_message(f'ログファイルを開きました: {os.path.basename(latest_log)}')
        except Exception as e:
            messagebox.showerror('エラー', f'ログファイルを開けませんでした: {e}')
            self.log_message(f'ログファイルを開くエラー: {e}')
    
    def find_latest_log_file(self):
        """最新のログファイルを探す"""
        if not os.path.exists(self.log_dir):
            return None
        
        log_files = []
        for file in os.listdir(self.log_dir):
            if file.endswith('.log'):
                file_path = os.path.join(self.log_dir, file)
                log_files.append((os.path.getmtime(file_path), file_path))
        
        if not log_files:
            return None
        
        return max(log_files, key=lambda x: x[0])[1]
    
    def start_log_monitor(self):
        """ログファイル監視を開始"""
        if self.log_monitor_running:
            return
        
        self.log_monitor_running = True
        self.log_file_path = self.find_latest_log_file()
        if self.log_file_path:
            self.last_log_position = os.path.getsize(self.log_file_path)
        
        def monitor():
            while self.log_monitor_running:
                try:
                    latest_log = self.find_latest_log_file()
                    if latest_log:
                        if latest_log != self.log_file_path:
                            self.log_file_path = latest_log
                            self.last_log_position = 0
                        
                        with open(self.log_file_path, 'r', encoding='utf-8', errors='ignore') as f:
                            f.seek(self.last_log_position)
                            new_lines = f.readlines()
                            if new_lines:
                                for line in new_lines:
                                    self.root.after(0, lambda l=line: self.append_log_line(l))
                                self.last_log_position = f.tell()
                except Exception:
                    pass
                
                time.sleep(0.5)
        
        thread = threading.Thread(target=monitor, daemon=True)
        thread.start()
    
    def stop_log_monitor(self):
        """ログファイル監視を停止"""
        self.log_monitor_running = False
    
    def append_log_line(self, line: str):
        """ログ行を追加（カラー表示対応）"""
        self.log_text.config(state=tk.NORMAL)
        
        # タグを決定
        tag = None
        if '[ERROR]' in line or 'エラー' in line:
            tag = 'ERROR'
        elif '[WARN]' in line or '警告' in line:
            tag = 'WARN'
        elif '[SUCCESS]' in line or '✓' in line:
            tag = 'SUCCESS'
        elif '[INFO]' in line:
            tag = 'INFO'
        elif '[DEBUG]' in line or '[デバッグ]' in line:
            tag = 'DEBUG'
        elif '[AI]' in line:
            tag = 'AI'
        elif '[建築]' in line:
            tag = '建築'
        elif '[ボット]' in line:
            tag = 'ボット'
        elif '[GUI]' in line:
            tag = 'GUI'
        elif '<' in line and '>' in line:  # チャット形式
            tag = 'チャット'
        
        # ログを追加
        if tag:
            self.log_text.insert(tk.END, line, tag)
        else:
            self.log_text.insert(tk.END, line)
        
        # 最大10000行に制限
        lines = self.log_text.get('1.0', tk.END).split('\n')
        if len(lines) > 10000:
            self.log_text.delete('1.0', f'{len(lines) - 10000}.0')
        self.log_text.see(tk.END)
        self.log_text.config(state=tk.DISABLED)
    
    def check_processes(self):
        """プロセスの状態を確認（非同期）"""
        def check_in_thread():
            try:
                node_running = self.is_bot_running()
                
                current_status = self.bot_status_label.cget('text')
                if node_running:
                    if current_status != '状態: 実行中':
                        self.root.after(0, lambda: self.bot_status_label.config(text='状態: 実行中', foreground='green'))
                        self.root.after(0, lambda: self.bot_start_button.config(state=tk.DISABLED))
                        self.root.after(0, lambda: self.bot_stop_button.config(state=tk.NORMAL))
                else:
                    if self.bot_process:
                        self.bot_process = None
                    if current_status != '状態: 未起動':
                        self.root.after(0, lambda: self.bot_status_label.config(text='状態: 未起動', foreground='gray'))
                        self.root.after(0, lambda: self.bot_start_button.config(state=tk.NORMAL))
                        self.root.after(0, lambda: self.bot_stop_button.config(state=tk.DISABLED))
            except Exception:
                pass
            
            self.root.after(5000, lambda: threading.Thread(target=check_in_thread, daemon=True).start())
        
        threading.Thread(target=check_in_thread, daemon=True).start()

    def is_bot_running(self) -> bool:
        """index.jsを実行しているBotプロセスがあるかを判定"""
        try:
            if platform.system() == 'Windows':
                # PowerShellでcommandlineにプロジェクトパスとindex.jsが含まれるnode.exeを抽出
                ps_cmd = (
                    "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | "
                    f"Where-Object {{ $_.CommandLine -like '*{self.project_dir.replace('\\\\', '\\\\\\\\')}*index.js*' }} | "
                    "Select-Object ProcessId | ConvertTo-Json"
                )
                result = subprocess.run(
                    ['powershell', '-Command', ps_cmd],
                    capture_output=True, text=True, timeout=2
                )
                stdout = result.stdout.strip()
                if not stdout:
                    return False
                try:
                    data = json.loads(stdout)
                    if isinstance(data, list):
                        return len(data) > 0
                    return bool(data)
                except Exception:
                    return False
            else:
                # Unix系: pgrepでコマンドラインにプロジェクトパスとindex.jsを含むものを検出
                result = subprocess.run(
                    ['pgrep', '-f', f'node.*{self.project_dir}.*index.js'],
                    capture_output=True, timeout=2
                )
                return result.returncode == 0
        except Exception:
            return False
    
    def check_activity(self):
        """Botの現在の活動状況を確認"""
        def check_in_thread():
            try:
                response = requests.get(f'{self.bot_url}/status', timeout=1)
                if response.status_code == 200:
                    data = response.json()
                    activity = data.get('currentActivity')
                    
                    # 活動状況を更新
                    if activity != self.current_activity:
                        self.current_activity = activity
                        self.root.after(0, lambda: self.update_activity_display(activity))
            except:
                # エラー時は活動状況をクリア
                if self.current_activity is not None:
                    self.current_activity = None
                    self.root.after(0, lambda: self.update_activity_display(None))
            
            # 2秒後に再確認
            self.root.after(2000, lambda: threading.Thread(target=check_in_thread, daemon=True).start())
        
        threading.Thread(target=check_in_thread, daemon=True).start()
    
    def update_activity_display(self, activity):
        """活動状況表示を更新"""
        self.activity_text.config(state=tk.NORMAL)
        self.activity_text.delete('1.0', tk.END)
        
        if activity:
            task = activity.get('task', '')
            is_idle = activity.get('isIdle', True)
            
            if not is_idle and task:
                # タスクの詳細を表示
                if 'craft' in task.lower() or '作成' in task:
                    # 道具作成の場合
                    self.activity_text.insert(tk.END, f'現在の活動: 道具を作成中\n')
                    self.activity_text.insert(tk.END, f'タスク: {task}\n')
                    # TODO: 材料情報を取得して表示
                elif 'collect' in task.lower() or '収集' in task:
                    # 材料収集の場合
                    self.activity_text.insert(tk.END, f'現在の活動: 材料を収集中\n')
                    self.activity_text.insert(tk.END, f'タスク: {task}\n')
                elif 'build' in task.lower() or '建築' in task:
                    # 建築の場合
                    self.activity_text.insert(tk.END, f'現在の活動: 建築中\n')
                    self.activity_text.insert(tk.END, f'タスク: {task}\n')
                else:
                    self.activity_text.insert(tk.END, f'現在の活動: {task}\n')
            else:
                self.activity_text.insert(tk.END, '現在の活動: アイドル状態（待機中）\n')
        else:
            self.activity_text.insert(tk.END, '現在の活動: アイドルまたは取得中...\n')
        
        self.activity_text.config(state=tk.DISABLED)
    
    def send_command(self):
        """コマンドを送信"""
        command = self.command_combo.get().strip()
        if not command:
            messagebox.showwarning('警告', 'コマンドを入力してください')
            return
        
        # 履歴に追加
        self.add_to_history(command)
        
        # 別スレッドで送信
        thread = threading.Thread(target=self._send_command_thread, args=(command,))
        thread.daemon = True
        thread.start()
        
        # 入力欄をクリア
        self.command_combo.set('')
        self.log_message(f'コマンド送信: {command}')
    
    def _send_command_thread(self, command: str):
        """コマンド送信スレッド"""
        try:
            response = requests.post(
                f'{self.bot_url}/command',
                json={'command': command, 'username': 'python_dialog'},
                timeout=5
            )
            
            if response.status_code == 200:
                result = response.json()
                self.root.after(0, lambda: self.log_message(f'✓ 送信成功: {command}'))
            else:
                self.root.after(0, lambda: self.log_message(f'✗ 送信失敗: {response.status_code}'))
        except requests.exceptions.ConnectionError:
            self.root.after(0, lambda: self.log_message(f'✗ 接続エラー: Botサーバーに接続できません'))
            self.root.after(0, lambda: self.status_label.config(text='接続エラー', foreground='red'))
        except Exception as e:
            self.root.after(0, lambda: self.log_message(f'✗ エラー: {str(e)}'))
    
    def clear_history(self):
        """履歴をクリア"""
        if messagebox.askyesno('確認', '本当に履歴をクリアしますか？'):
            self.command_history = []
            self.save_history()
            self.update_command_combo()
            self.log_message('履歴をクリアしました')
    
    def log_message(self, message: str):
        """ログにメッセージを追加（GUI操作用）"""
        timestamp = datetime.now().strftime('%Y/%m/%d %H:%M:%S')
        log_entry = f'[GUI] [{timestamp}] {message}\n'
        
        self.log_text.config(state=tk.NORMAL)
        self.log_text.insert(tk.END, log_entry, 'GUI')
        self.log_text.see(tk.END)
        self.log_text.config(state=tk.DISABLED)
    
    def check_server_status(self):
        """サーバーの状態を確認（非同期）"""
        def check_in_thread():
            try:
                server_config = self.config.get('server', {})
                host = server_config.get('host', 'localhost')
                port = server_config.get('port', 25565)
                
                sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
                sock.settimeout(0.5)
                
                try:
                    result = sock.connect_ex((host, port))
                    sock.close()
                    
                    current_status = self.server_status_label.cget('text')
                    if result == 0:
                        if '起動中' not in current_status:
                            self.root.after(0, lambda: self.server_status_label.config(text='サーバー: 起動中', foreground='green'))
                    else:
                        if '停止中' not in current_status:
                            self.root.after(0, lambda: self.server_status_label.config(text='サーバー: 停止中', foreground='red'))
                except Exception:
                    sock.close()
                    current_status = self.server_status_label.cget('text')
                    if '停止中' not in current_status:
                        self.root.after(0, lambda: self.server_status_label.config(text='サーバー: 停止中', foreground='red'))
            except Exception:
                pass
            
            self.root.after(5000, lambda: threading.Thread(target=check_in_thread, daemon=True).start())
        
        threading.Thread(target=check_in_thread, daemon=True).start()
    
    def check_status(self):
        """Botのステータスを確認（非同期）"""
        def check_in_thread():
            try:
                response = requests.get(f'{self.bot_url}/status', timeout=1)
                if response.status_code == 200:
                    data = response.json()
                    status_text = f"接続中 - Bot: {data.get('bot', 'unknown')}"
                    self.root.after(0, lambda: self.status_label.config(text=status_text, foreground='green'))
                else:
                    self.root.after(0, lambda: self.status_label.config(text='接続エラー', foreground='red'))
            except:
                pass
            
            self.root.after(10000, lambda: threading.Thread(target=check_in_thread, daemon=True).start())
        
        threading.Thread(target=check_in_thread, daemon=True).start()
    
    def on_closing(self):
        """ウィンドウを閉じる時の処理"""
        if self.bot_process and self.bot_process.poll() is None:
            if messagebox.askyesno('確認', 'Botが実行中です。終了しますか？'):
                self.stop_bot()
        self.stop_log_monitor()
        self.root.destroy()
    
    def run(self):
        """アプリケーションを実行"""
        self.root.mainloop()

if __name__ == '__main__':
    import sys
    
    # コマンドライン引数からURLを取得
    bot_url = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000'
    project_dir = sys.argv[2] if len(sys.argv) > 2 else None
    
    app = CommandDialog(bot_url=bot_url, project_dir=project_dir)
    app.run()
