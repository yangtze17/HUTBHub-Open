cmake_minimum_required(VERSION 3.22)
project("agora_proot" LANGUAGES C CXX)

add_library(agora_proot SHARED
    proot_jni.cpp
    atomic_file_jni.cpp
    managed_directory_files.cpp
    managed_directory_jni.cpp
)
target_link_options(agora_proot PRIVATE
    -Wl,--build-id=none -Wl,--hash-style=gnu -Wl,--icf=all
)
