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
        self.command_history = self.load_history()
        self.config = self.load_config()
        
        # プロセス管理
        self.bot_process = None
        self.client_process = None
        
        # プロジェクトディレクトリをログに出力
        print(f'プロジェクトディレクトリ: {self.project_dir}')
        
        # GUIの初期化
        self.root = tk.Tk()
        self.root.title('Minecraft Bot コントロールパネル')
        self.root.geometry('1000x700')
        self.root.resizable(True, True)
        
        # 終了時の処理
        self.root.protocol("WM_DELETE_WINDOW", self.on_closing)
        
        self.setup_ui()
        self.update_history_list()
        
        # 定期的にステータスを確認
        self.check_status()
        self.check_processes()
        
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
        self.update_history_list()
    
    def setup_ui(self):
        """UIをセットアップ"""
        # メインフレーム
        main_frame = ttk.Frame(self.root, padding="10")
        main_frame.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        
        self.root.columnconfigure(0, weight=1)
        self.root.rowconfigure(0, weight=1)
        main_frame.columnconfigure(1, weight=1)
        main_frame.rowconfigure(1, weight=1)
        
        # タイトル
        title_label = ttk.Label(main_frame, text='Minecraft Bot コントロールパネル', 
                               font=('Arial', 18, 'bold'))
        title_label.grid(row=0, column=0, columnspan=2, pady=(0, 15))
        
        # 左側: コントロールパネル
        left_frame = ttk.LabelFrame(main_frame, text='コントロール', padding="15")
        left_frame.grid(row=1, column=0, sticky=(tk.W, tk.E, tk.N, tk.S), padx=(0, 5))
        left_frame.columnconfigure(0, weight=1)
        
        # Bot起動/停止ボタン
        bot_frame = ttk.LabelFrame(left_frame, text='Bot管理', padding="10")
        bot_frame.grid(row=0, column=0, sticky=(tk.W, tk.E), pady=(0, 10))
        bot_frame.columnconfigure(0, weight=1)
        bot_frame.columnconfigure(1, weight=1)
        
        self.bot_start_button = ttk.Button(bot_frame, text='Bot起動', 
                                          command=self.start_bot, state=tk.NORMAL)
        self.bot_start_button.grid(row=0, column=0, padx=(0, 5), sticky=(tk.W, tk.E))
        
        self.bot_stop_button = ttk.Button(bot_frame, text='Bot停止', 
                                         command=self.stop_bot, state=tk.DISABLED)
        self.bot_stop_button.grid(row=0, column=1, sticky=(tk.W, tk.E))
        
        self.bot_status_label = ttk.Label(bot_frame, text='状態: 未起動', foreground='gray')
        self.bot_status_label.grid(row=1, column=0, columnspan=2, pady=(5, 0))
        
        # マインクラフトクライアント起動ボタン
        client_frame = ttk.LabelFrame(left_frame, text='Minecraftクライアント', padding="10")
        client_frame.grid(row=1, column=0, sticky=(tk.W, tk.E), pady=(0, 10))
        client_frame.columnconfigure(0, weight=1)
        
        self.client_start_button = ttk.Button(client_frame, text='クライアント起動', 
                                             command=self.start_client)
        self.client_start_button.grid(row=0, column=0, sticky=(tk.W, tk.E))
        
        self.client_status_label = ttk.Label(client_frame, text='状態: 未起動', foreground='gray')
        self.client_status_label.grid(row=1, column=0, pady=(5, 0))
        
        # コマンド入力
        command_frame = ttk.LabelFrame(left_frame, text='コマンド入力', padding="10")
        command_frame.grid(row=2, column=0, sticky=(tk.W, tk.E), pady=(0, 10))
        command_frame.columnconfigure(0, weight=1)
        
        ttk.Label(command_frame, text='コマンド:').grid(row=0, column=0, sticky=tk.W, pady=(0, 5))
        self.command_entry = ttk.Entry(command_frame)
        self.command_entry.grid(row=1, column=0, sticky=(tk.W, tk.E), pady=(0, 5))
        self.command_entry.bind('<Return>', lambda e: self.send_command())
        
        send_button = ttk.Button(command_frame, text='送信', command=self.send_command)
        send_button.grid(row=2, column=0, pady=(0, 5))
        
        # 履歴クリアボタン
        clear_button = ttk.Button(command_frame, text='履歴をクリア', command=self.clear_history)
        clear_button.grid(row=3, column=0, pady=(0, 10))
        
        # ログ表示ボタン
        log_frame = ttk.LabelFrame(left_frame, text='ログ', padding="10")
        log_frame.grid(row=3, column=0, sticky=(tk.W, tk.E), pady=(0, 10))
        log_frame.columnconfigure(0, weight=1)
        
        view_log_button = ttk.Button(log_frame, text='ログファイルを開く', 
                                    command=self.open_log_file)
        view_log_button.grid(row=0, column=0, sticky=(tk.W, tk.E))
        
        # ステータス表示
        status_frame = ttk.LabelFrame(left_frame, text='接続ステータス', padding="10")
        status_frame.grid(row=4, column=0, sticky=(tk.W, tk.E))
        
        self.status_label = ttk.Label(status_frame, text='接続中...', foreground='blue')
        self.status_label.grid(row=0, column=0, sticky=tk.W)
        
        # 右側: 履歴
        right_frame = ttk.LabelFrame(main_frame, text='コマンド履歴（最近使用したものが上）', padding="10")
        right_frame.grid(row=1, column=1, sticky=(tk.W, tk.E, tk.N, tk.S))
        right_frame.columnconfigure(0, weight=1)
        right_frame.rowconfigure(0, weight=1)
        
        # 履歴リスト
        history_frame = ttk.Frame(right_frame)
        history_frame.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        history_frame.columnconfigure(0, weight=1)
        history_frame.rowconfigure(0, weight=1)
        
        # スクロール可能なリストボックス
        scrollbar = ttk.Scrollbar(history_frame)
        scrollbar.grid(row=0, column=1, sticky=(tk.N, tk.S))
        
        self.history_listbox = tk.Listbox(history_frame, yscrollcommand=scrollbar.set, 
                                          selectmode=tk.SINGLE, font=('Consolas', 10))
        self.history_listbox.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        self.history_listbox.bind('<Double-Button-1>', lambda e: self.select_from_history())
        self.history_listbox.bind('<Return>', lambda e: self.select_from_history())
        
        scrollbar.config(command=self.history_listbox.yview)
        
        # 履歴選択ボタン
        select_button = ttk.Button(right_frame, text='選択したコマンドを実行', 
                                  command=self.select_from_history)
        select_button.grid(row=1, column=0, pady=(10, 0))
        
        # ログ表示エリア
        log_frame = ttk.LabelFrame(main_frame, text='ログ', padding="10")
        log_frame.grid(row=2, column=0, columnspan=2, sticky=(tk.W, tk.E, tk.N, tk.S), pady=(10, 0))
        log_frame.columnconfigure(0, weight=1)
        log_frame.rowconfigure(0, weight=1)
        
        self.log_text = scrolledtext.ScrolledText(log_frame, height=10, font=('Consolas', 9))
        self.log_text.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        self.log_text.config(state=tk.DISABLED)
    
    def start_bot(self):
        """Botを起動"""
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
            
            # npm startを実行
            if platform.system() == 'Windows':
                # Windowsの場合、新しいコンソールウィンドウで実行
                # stdout/stderrをNoneにして、コンソールに直接出力されるようにする
                self.bot_process = subprocess.Popen(
                    ['cmd', '/c', 'start', 'cmd', '/k', 'npm', 'start'],
                    cwd=self.project_dir,
                    stdout=None,
                    stderr=None,
                    stdin=None,
                    creationflags=subprocess.CREATE_NEW_CONSOLE | subprocess.DETACHED_PROCESS
                )
            else:
                # Unix系の場合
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
            
        except Exception as e:
            messagebox.showerror('エラー', f'Bot起動エラー: {e}')
            self.bot_start_button.config(state=tk.NORMAL)
            self.bot_status_label.config(text='状態: 起動失敗', foreground='red')
            self.log_message(f'Bot起動エラー: {e}')
    
    def _verify_bot_started(self):
        """Botが正常に起動したか確認"""
        # nodeプロセスが実行中か確認
        try:
            if platform.system() == 'Windows':
                result = subprocess.run(['tasklist', '/FI', 'IMAGENAME eq node.exe'], 
                                      capture_output=True, text=True, timeout=3)
                if 'node.exe' in result.stdout:
                    self.bot_status_label.config(text='状態: 実行中', foreground='green')
                    self.log_message('Botが正常に起動しました')
                else:
                    # プロセスが見つからない場合、起動に失敗した可能性
                    if self.bot_process and self.bot_process.poll() is not None:
                        self.bot_status_label.config(text='状態: 起動失敗', foreground='red')
                        self.bot_start_button.config(state=tk.NORMAL)
                        self.bot_stop_button.config(state=tk.DISABLED)
                        self.log_message('警告: Botプロセスが見つかりません。コンソールウィンドウでエラーを確認してください。')
        except Exception as e:
            self.log_message(f'プロセス確認エラー: {e}')
    
    
    def stop_bot(self):
        """Botを停止"""
        if not self.bot_process:
            return
        
        try:
            if messagebox.askyesno('確認', 'Botを停止しますか？'):
                self.log_message('Botを停止中...')
                
                if platform.system() == 'Windows':
                    # Windowsの場合、プロセスツリーを終了
                    subprocess.run(['taskkill', '/F', '/T', '/PID', str(self.bot_process.pid)], 
                                 capture_output=True)
                else:
                    self.bot_process.terminate()
                    try:
                        self.bot_process.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        self.bot_process.kill()
                
                self.bot_process = None
                self.bot_start_button.config(state=tk.NORMAL)
                self.bot_stop_button.config(state=tk.DISABLED)
                self.bot_status_label.config(text='状態: 停止', foreground='gray')
                self.log_message('Botを停止しました')
        except Exception as e:
            messagebox.showerror('エラー', f'Bot停止エラー: {e}')
            self.log_message(f'Bot停止エラー: {e}')
    
    def start_client(self):
        """Minecraftクライアントを起動"""
        try:
            client_config = self.config.get('client', {})
            launch_method = client_config.get('launchMethod', 'launcher')
            launcher_path = client_config.get('launcherPath')
            
            self.log_message('Minecraftクライアントを起動中...')
            
            if launch_method == 'launcher':
                # 設定されたパスを確認
                if launcher_path and launcher_path.lower() != 'null':
                    # パスが存在するか確認
                    if not os.path.exists(launcher_path):
                        self.log_message(f'警告: 設定されたパスが存在しません: {launcher_path}')
                        launcher_path = None
                    elif os.path.isdir(launcher_path):
                        # ディレクトリの場合は実行ファイルではない
                        self.log_message(f'警告: 設定されたパスはディレクトリです: {launcher_path}')
                        launcher_path = None
                    elif not launcher_path.lower().endswith(('.exe', '.lnk', '.bat', '.cmd')):
                        # 実行ファイルでない可能性
                        self.log_message(f'警告: 設定されたパスが実行ファイルではない可能性があります: {launcher_path}')
                
                # デフォルトのパスを試行
                if not launcher_path or launcher_path.lower() == 'null':
                    default_paths = []
                    if platform.system() == 'Windows':
                        appdata = os.environ.get('APPDATA', '')
                        localappdata = os.environ.get('LOCALAPPDATA', '')
                        program_files = os.environ.get('ProgramFiles', 'C:\\Program Files')
                        program_files_x86 = os.environ.get('ProgramFiles(x86)', 'C:\\Program Files (x86)')
                        
                        default_paths = [
                            os.path.join(localappdata, 'Programs', 'launcher', 'Minecraft.exe'),
                            os.path.join(program_files, 'Minecraft Launcher', 'MinecraftLauncher.exe'),
                            os.path.join(program_files_x86, 'Minecraft Launcher', 'MinecraftLauncher.exe'),
                            os.path.join(appdata, 'Microsoft', 'Windows', 'Start Menu', 
                                        'Programs', 'Minecraft Launcher.lnk'),
                            'C:\\Program Files\\Minecraft Launcher\\MinecraftLauncher.exe',
                            'C:\\Program Files (x86)\\Minecraft Launcher\\MinecraftLauncher.exe',
                            'C:\\Users\\' + os.environ.get('USERNAME', '') + '\\AppData\\Local\\Programs\\launcher\\Minecraft.exe'
                        ]
                    
                    self.log_message('Minecraft Launcherを自動検出中...')
                    for path in default_paths:
                        if os.path.exists(path):
                            launcher_path = path
                            self.log_message(f'Minecraft Launcherを発見: {path}')
                            break
                
                if not launcher_path or not os.path.exists(launcher_path):
                    error_msg = (
                        'Minecraft Launcherが見つかりません。\n\n'
                        '以下のいずれかの方法で解決してください：\n'
                        '1. config.yamlのclient.launcherPathに正しいパスを設定\n'
                        '2. Minecraft Launcherをインストール\n\n'
                        '一般的なパス:\n'
                        '- C:\\Program Files\\Minecraft Launcher\\MinecraftLauncher.exe\n'
                        '- C:\\Users\\[ユーザー名]\\AppData\\Local\\Programs\\launcher\\Minecraft.exe'
                    )
                    messagebox.showerror('エラー', error_msg)
                    self.log_message('エラー: Minecraft Launcherが見つかりません')
                    return
                
                # 実行ファイルかどうか確認
                if os.path.isdir(launcher_path):
                    messagebox.showerror('エラー', 
                        f'設定されたパスはディレクトリです。実行ファイルを指定してください。\n\n'
                        f'現在のパス: {launcher_path}')
                    self.log_message(f'エラー: パスがディレクトリです: {launcher_path}')
                    return
                
                self.log_message(f'Minecraft Launcherを起動: {launcher_path}')
                
                if platform.system() == 'Windows':
                    # Windowsの場合、新しいプロセスとして起動
                    if launcher_path.lower().endswith('.lnk'):
                        # ショートカットの場合は、startコマンドを使用
                        self.client_process = subprocess.Popen(
                            ['cmd', '/c', 'start', '', launcher_path],
                            creationflags=subprocess.CREATE_NEW_CONSOLE | subprocess.DETACHED_PROCESS
                        )
                    else:
                        # 実行ファイルの場合
                        self.client_process = subprocess.Popen(
                            [launcher_path],
                            creationflags=subprocess.CREATE_NEW_CONSOLE | subprocess.DETACHED_PROCESS,
                            stdout=None,
                            stderr=None,
                            stdin=None
                        )
                else:
                    self.client_process = subprocess.Popen([launcher_path])
                
                self.client_status_label.config(text='状態: 起動中', foreground='green')
                self.log_message(f'✓ Minecraft Launcherを起動しました: {launcher_path}')
                
                server_config = self.config.get('server', {})
                server_address = f"{server_config.get('host', 'localhost')}:{server_config.get('port', 25565)}"
                self.log_message(f'サーバー "{server_address}" に手動で接続してください')
            else:
                messagebox.showinfo('情報', 'direct起動方法は現在サポートされていません')
                
        except Exception as e:
            error_msg = f'クライアント起動エラー: {e}'
            messagebox.showerror('エラー', error_msg)
            self.log_message(f'✗ {error_msg}')
            import traceback
            self.log_message(f'詳細: {traceback.format_exc()}')
    
    def open_log_file(self):
        """ログファイルを開く"""
        log_dir = os.path.join(self.project_dir, 'logs')
        if not os.path.exists(log_dir):
            messagebox.showinfo('情報', 'ログディレクトリが存在しません')
            return
        
        # 最新のログファイルを探す
        log_files = []
        if os.path.exists(log_dir):
            for file in os.listdir(log_dir):
                if file.endswith('.log'):
                    file_path = os.path.join(log_dir, file)
                    log_files.append((os.path.getmtime(file_path), file_path))
        
        if not log_files:
            messagebox.showinfo('情報', 'ログファイルが見つかりません')
            return
        
        # 最新のログファイルを開く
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
    
    def check_processes(self):
        """プロセスの状態を確認"""
        def check():
            # Botプロセスの状態（nodeプロセスで確認）
            try:
                if platform.system() == 'Windows':
                    result = subprocess.run(['tasklist', '/FI', 'IMAGENAME eq node.exe'], 
                                          capture_output=True, text=True, timeout=2)
                    node_running = 'node.exe' in result.stdout
                else:
                    result = subprocess.run(['pgrep', '-f', 'node.*index.js'], 
                                          capture_output=True, timeout=2)
                    node_running = result.returncode == 0
                
                if node_running:
                    # nodeプロセスが実行中
                    if self.bot_status_label.cget('text') != '状態: 実行中':
                        self.bot_status_label.config(text='状態: 実行中', foreground='green')
                        self.bot_start_button.config(state=tk.DISABLED)
                        self.bot_stop_button.config(state=tk.NORMAL)
                else:
                    # nodeプロセスが停止
                    if self.bot_process:
                        self.bot_process = None
                    if self.bot_status_label.cget('text') != '状態: 未起動':
                        self.bot_status_label.config(text='状態: 未起動', foreground='gray')
                        self.bot_start_button.config(state=tk.NORMAL)
                        self.bot_stop_button.config(state=tk.DISABLED)
            except Exception as e:
                # エラーは無視（プロセス確認が失敗しても続行）
                pass
            
            # クライアントプロセスの状態
            if self.client_process:
                if self.client_process.poll() is None:
                    self.client_status_label.config(text='状態: 実行中', foreground='green')
                else:
                    self.client_process = None
                    self.client_status_label.config(text='状態: 停止', foreground='gray')
            else:
                self.client_status_label.config(text='状態: 未起動', foreground='gray')
            
            # 2秒後に再確認
            self.root.after(2000, check)
        
        check()
    
    def update_history_list(self):
        """履歴リストを更新"""
        self.history_listbox.delete(0, tk.END)
        
        # 最近使用した順にソート
        sorted_history = sorted(self.command_history, 
                              key=lambda x: x.get('lastUsed', ''), 
                              reverse=True)
        
        for item in sorted_history[:50]:  # 最大50件表示
            command = item.get('command', '')
            use_count = item.get('useCount', 1)
            last_used = item.get('lastUsed', '')
            
            if last_used:
                try:
                    dt = datetime.fromisoformat(last_used.replace('Z', '+00:00'))
                    last_used_str = dt.strftime('%Y/%m/%d %H:%M')
                except:
                    last_used_str = last_used
            else:
                last_used_str = '未使用'
            
            display_text = f"{command[:40]:<40} (使用: {use_count}回, 最終: {last_used_str})"
            self.history_listbox.insert(tk.END, display_text)
    
    def select_from_history(self):
        """履歴から選択したコマンドを実行"""
        selection = self.history_listbox.curselection()
        if not selection:
            messagebox.showinfo('情報', '履歴からコマンドを選択してください')
            return
        
        index = selection[0]
        sorted_history = sorted(self.command_history, 
                              key=lambda x: x.get('lastUsed', ''), 
                              reverse=True)
        
        if index < len(sorted_history):
            command = sorted_history[index].get('command', '')
            self.command_entry.delete(0, tk.END)
            self.command_entry.insert(0, command)
            self.send_command()
    
    def send_command(self):
        """コマンドを送信"""
        command = self.command_entry.get().strip()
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
        self.command_entry.delete(0, tk.END)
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
            self.update_history_list()
            self.log_message('履歴をクリアしました')
    
    def log_message(self, message: str):
        """ログにメッセージを追加"""
        timestamp = datetime.now().strftime('%Y/%m/%d %H:%M:%S')
        log_entry = f'[{timestamp}] {message}\n'
        
        self.log_text.config(state=tk.NORMAL)
        self.log_text.insert(tk.END, log_entry)
        self.log_text.see(tk.END)
        self.log_text.config(state=tk.DISABLED)
    
    def check_status(self):
        """Botのステータスを確認"""
        def check():
            try:
                response = requests.get(f'{self.bot_url}/status', timeout=2)
                if response.status_code == 200:
                    data = response.json()
                    status_text = f"接続中 - Bot: {data.get('bot', 'unknown')}"
                    self.status_label.config(text=status_text, foreground='green')
                else:
                    self.status_label.config(text='接続エラー', foreground='red')
            except:
                self.status_label.config(text='接続エラー', foreground='red')
            
            # 5秒後に再確認
            self.root.after(5000, check)
        
        check()
    
    def on_closing(self):
        """ウィンドウを閉じる時の処理"""
        if self.bot_process and self.bot_process.poll() is None:
            if messagebox.askyesno('確認', 'Botが実行中です。終了しますか？'):
                self.stop_bot()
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
